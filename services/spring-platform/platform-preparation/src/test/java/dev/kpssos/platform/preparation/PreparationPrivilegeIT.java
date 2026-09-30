package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the migration / runtime PRIVILEGE seam (§M28 / §M9.6 R3). The migration
 * owner provisions {@code preparation}; the context's runtime role gets the exact least-privilege
 * boundary of V011 and nothing on any sibling schema.
 */
class PreparationPrivilegeIT {

  private static final UUID EXAM = BaselineTarget.KPSS_V1.examVersionId();
  private static final UUID CURRICULUM = BaselineTarget.KPSS_V1.curriculumVersionId();

  private static void insertPreparation(JdbcClient app, UUID id, UUID user) {
    app.sql(
            "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'user_created')")
        .params(id.toString(), user.toString(), EXAM.toString(), CURRICULUM.toString())
        .update();
  }

  // ---- immutable tables ----------------------------------------------------------------------------

  @Test
  void theRuntimeRoleCanSelectAndInsertPreparationsButNeverUpdateDeleteOrTruncate() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();

      assertThatCode(() -> insertPreparation(app, UUID.randomUUID(), SyntheticLearners.U1)).doesNotThrowAnyException();
      // many Preparations for the same user: the runtime role may create as many as it likes
      assertThatCode(() -> insertPreparation(app, UUID.randomUUID(), SyntheticLearners.U1)).doesNotThrowAnyException();
      assertThat(app.sql("SELECT count(*)::int FROM preparation.preparation WHERE user_id = ?::uuid").param(SyntheticLearners.U1.toString()).query(Integer.class).single())
          .isEqualTo(2);

      for (String forbidden :
          new String[] {
            "UPDATE preparation.preparation SET origin = 'user_created'",
            "DELETE FROM preparation.preparation",
            "TRUNCATE preparation.preparation",
            "UPDATE preparation.legacy_user_preparation_map SET migrated_from = 'x'",
            "DELETE FROM preparation.legacy_user_preparation_map",
            "TRUNCATE preparation.legacy_user_preparation_map"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update()).as("runtime role must be denied: %s", forbidden).hasStackTraceContaining("permission denied");
      }
    }
  }

  // ---- the selected pointer: it may move, its owner never changes, it is never deleted -------------------

  @Test
  void theRuntimeRoleCanMoveTheSelectedPointerButNeverReOwnOrDeleteIt() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();
      UUID a = UUID.randomUUID();
      UUID b = UUID.randomUUID();
      insertPreparation(app, a, SyntheticLearners.U1);
      insertPreparation(app, b, SyntheticLearners.U1);
      app.sql("INSERT INTO preparation.selected_preparation (user_id, preparation_id) VALUES (?::uuid, ?::uuid)")
          .params(SyntheticLearners.U1.toString(), a.toString())
          .update();

      assertThatCode(
              () ->
                  app.sql("UPDATE preparation.selected_preparation SET preparation_id = ?::uuid, updated_at = now() WHERE user_id = ?::uuid")
                      .params(b.toString(), SyntheticLearners.U1.toString())
                      .update())
          .as("column-level UPDATE on preparation_id / updated_at")
          .doesNotThrowAnyException();

      assertThatThrownBy(() -> app.sql("UPDATE preparation.selected_preparation SET user_id = ?::uuid").param(SyntheticLearners.U2.toString()).update())
          .as("the owner column is not updatable by the runtime role")
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> app.sql("DELETE FROM preparation.selected_preparation").update()).hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> app.sql("TRUNCATE preparation.selected_preparation").update()).hasStackTraceContaining("permission denied");
    }
  }

  // ---- mutable-by-design tables -------------------------------------------------------------------------

  @Test
  void theRuntimeRoleCanAdvanceTheCheckpointButNeverDeleteIt() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();

      assertThatCode(
              () ->
                  app.sql(
                          "INSERT INTO preparation.baseline_migration_checkpoint (run_key, status, started_at, updated_at)"
                              + " VALUES ('k', 'in_progress', now(), now())")
                      .update())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("UPDATE preparation.baseline_migration_checkpoint SET processed_count = 5 WHERE run_key = 'k'").update())
          .doesNotThrowAnyException();
      assertThatThrownBy(() -> app.sql("DELETE FROM preparation.baseline_migration_checkpoint").update()).hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void theRuntimeRoleCanSelectInsertAndUpdateTheOutboxButNeverDelete() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();
      String eventId = UUID.randomUUID().toString();

      assertThatCode(
              () ->
                  app.sql(
                          "INSERT INTO preparation.platform_outbox"
                              + " (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                              + " VALUES (?::uuid, 'preparation.preparationCreated', '1.0.0', 'preparation', 'x', '{}'::jsonb)")
                      .param(eventId)
                      .update())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("UPDATE preparation.platform_outbox SET processed_at = now() WHERE event_id = ?::uuid").param(eventId).update())
          .doesNotThrowAnyException();
      assertThatThrownBy(() -> app.sql("DELETE FROM preparation.platform_outbox WHERE event_id = ?::uuid").param(eventId).update())
          .hasStackTraceContaining("permission denied");
    }
  }

  // ---- isolation ------------------------------------------------------------------------------------------

  @Test
  void theRuntimeRoleCannotRunDdlInItsOwnSchema() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      assertThatThrownBy(() -> runtime.jdbc().sql("CREATE TABLE preparation.sneaky (id int)").update()).hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> runtime.jdbc().sql("ALTER TABLE preparation.preparation ADD COLUMN sneaky text").update()).hasStackTraceContaining("must be owner");
      assertThatThrownBy(() -> runtime.jdbc().sql("DROP TRIGGER trg_preparation_immutable ON preparation.preparation").update()).hasStackTraceContaining("must be owner");
    }
  }

  @Test
  void theMigrationRoleAndTheRuntimeRoleAreDistinctIdentities() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      String migrationRole = JdbcClient.create(p.ownerConnection()).sql("SELECT current_user").query(String.class).single();
      String runtimeRole = runtime.jdbc().sql("SELECT current_user").query(String.class).single();

      assertThat(migrationRole).isNotEqualTo(runtimeRole);
      assertThat(migrationRole).startsWith("prep_owner_");
      assertThat(runtimeRole).isEqualTo(PreparationProvisioning.RUNTIME_ROLE);
    }
  }

  @Test
  void theRuntimeRoleCannotReachAnySiblingContextTable() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      for (String table :
          new String[] {
            "public.platform_outbox",
            "account_lifecycle.account_standing",
            "curriculum_registry.curriculum_version",
            "exam_catalog.exam_version"
          }) {
        assertThatThrownBy(() -> runtime.jdbc().sql("SELECT * FROM " + table).query().listOfRows())
            .as("no cross-context read of %s", table)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void aForeignRoleCannotReachThePreparationTables() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated()) {
      String foreignRole = "prep_foreign_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_pw";
      PostgresSupport.execAdmin("CREATE ROLE " + foreignRole + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource foreign = p.poolAs(foreignRole, pw)) {
        assertThatThrownBy(() -> JdbcClient.create(foreign).sql("SELECT * FROM preparation.preparation").query().listOfRows())
            .hasStackTraceContaining("permission denied");
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  // ---- the startup privilege guard -------------------------------------------------------------------------

  @Test
  void theStartupGuardAcceptsExactlyTheCanonicalBoundary() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      assertThatCode(() -> new PreparationRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
    }
  }

  @Test
  void theStartupGuardFailsClosedForAnOverPrivilegedRuntimeRole() {
    for (String extra :
        new String[] {
          "GRANT DELETE ON preparation.selected_preparation TO " + PreparationProvisioning.RUNTIME_ROLE,
          "GRANT UPDATE ON preparation.preparation TO " + PreparationProvisioning.RUNTIME_ROLE,
          "GRANT UPDATE (user_id) ON preparation.selected_preparation TO " + PreparationProvisioning.RUNTIME_ROLE,
          "GRANT DELETE ON preparation.platform_outbox TO " + PreparationProvisioning.RUNTIME_ROLE
        }) {
      try (PreparationProvisioning p = PreparationProvisioning.migrated();
          ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
        JdbcClient.create(p.ownerConnection()).sql(extra).update();

        assertThatThrownBy(() -> new PreparationRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce())
            .as("over-privilege must fail closed: %s", extra)
            .isInstanceOf(PlatformConfigurationException.class);
      }
    }
  }

  @Test
  void theStartupGuardFailsClosedForAnUnderPrivilegedRuntimeRole() {
    for (String less :
        new String[] {
          "REVOKE INSERT ON preparation.legacy_user_preparation_map FROM " + PreparationProvisioning.RUNTIME_ROLE,
          "REVOKE UPDATE (preparation_id) ON preparation.selected_preparation FROM " + PreparationProvisioning.RUNTIME_ROLE,
          "REVOKE UPDATE ON preparation.baseline_migration_checkpoint FROM " + PreparationProvisioning.RUNTIME_ROLE,
          "REVOKE INSERT ON preparation.preparation FROM " + PreparationProvisioning.RUNTIME_ROLE
        }) {
      try (PreparationProvisioning p = PreparationProvisioning.migrated();
          ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
        JdbcClient.create(p.ownerConnection()).sql(less).update();

        assertThatThrownBy(() -> new PreparationRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce())
            .as("under-privilege must fail closed: %s", less)
            .isInstanceOf(PlatformConfigurationException.class);
      }
    }
  }
}
