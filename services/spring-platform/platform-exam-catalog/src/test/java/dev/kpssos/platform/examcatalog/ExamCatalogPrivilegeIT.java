package dev.kpssos.platform.examcatalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Exam Catalog migration / runtime PRIVILEGE seam (§M28 / §M9.6 R3).
 * The migration owner provisions {@code exam_catalog}; the context's runtime role gets SELECT +
 * INSERT on the three exam-catalog tables (NO UPDATE/DELETE — immutable) and SELECT + INSERT +
 * UPDATE on the outbox table (NO DELETE).
 */
class ExamCatalogPrivilegeIT {

  private ContextBoundDataSource runtime(ExamCatalogProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "exam-catalog", p.adminUrl, ExamCatalogProvisioning.SCHEMA, ExamCatalogProvisioning.RUNTIME_ROLE, ExamCatalogProvisioning.RUNTIME_PW, 2));
  }

  @Test
  void theRuntimeRoleCanSelectAndInsertOnTheThreeExamTablesButNeverUpdateOrDelete() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      JdbcClient app = runtime.jdbc();
      String defId = UUID.randomUUID().toString();

      assertThatCode(() -> app.sql("INSERT INTO exam_catalog.exam_definition (id, code, name) VALUES (?::uuid, 'kpss', 'KPSS')").param(defId).update())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("SELECT count(*) FROM exam_catalog.exam_definition").query().listOfRows())
          .doesNotThrowAnyException();

      for (String forbidden :
          new String[] {
            "UPDATE exam_catalog.exam_definition SET name = 'x'",
            "DELETE FROM exam_catalog.exam_definition",
            "TRUNCATE exam_catalog.exam_definition"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update()).as("runtime role must be denied: %s", forbidden).hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void theRuntimeRoleCanSelectInsertAndUpdateTheOutboxButNeverDelete() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      JdbcClient app = runtime.jdbc();
      String eventId = UUID.randomUUID().toString();

      assertThatCode(
              () ->
                  app.sql(
                          "INSERT INTO exam_catalog.platform_outbox"
                              + " (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                              + " VALUES (?::uuid, 'examCatalog.examVersionPublished', '1.0.0', 'examVersion', 'x', '{}'::jsonb)")
                      .param(eventId)
                      .update())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("UPDATE exam_catalog.platform_outbox SET processed_at = now() WHERE event_id = ?::uuid").param(eventId).update())
          .doesNotThrowAnyException();
      assertThatThrownBy(() -> app.sql("DELETE FROM exam_catalog.platform_outbox WHERE event_id = ?::uuid").param(eventId).update())
          .hasStackTraceContaining("permission denied");
    }
  }

  /** W9-K (V022, WAVE9 T2a): the scoring policy table is SELECT/INSERT for the runtime role, never UPDATE/DELETE. */
  @Test
  void theRuntimeRoleCanSelectAndInsertScoringPoliciesButNeverUpdateOrDelete() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      JdbcClient app = runtime.jdbc();
      String defId = UUID.randomUUID().toString();
      String versionId = UUID.randomUUID().toString();
      app.sql("INSERT INTO exam_catalog.exam_definition (id, code, name) VALUES (?::uuid, 'kpss-policy', 'KPSS')").param(defId).update();
      app.sql("INSERT INTO exam_catalog.exam_version (id, exam_definition_id, published_at) VALUES (?::uuid, ?::uuid, now())")
          .params(versionId, defId)
          .update();

      assertThatCode(
              () ->
                  app.sql(
                          "INSERT INTO exam_catalog.exam_scoring_policy"
                              + " (id, exam_version_id, rule_kind, wrong_answers_per_deduction, net_scale, policy_hash, provenance)"
                              + " VALUES (?::uuid, ?::uuid, 'NET_WRONG_PENALTY', 4, 2, repeat('a', 64), 'test')")
                      .params(UUID.randomUUID().toString(), versionId)
                      .update())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("SELECT count(*) FROM exam_catalog.exam_scoring_policy").query().listOfRows())
          .doesNotThrowAnyException();

      for (String forbidden :
          new String[] {
            "UPDATE exam_catalog.exam_scoring_policy SET provenance = 'x'",
            "DELETE FROM exam_catalog.exam_scoring_policy",
            "TRUNCATE exam_catalog.exam_scoring_policy"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update()).as("runtime role must be denied: %s", forbidden).hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void theRuntimeRoleCannotRunDdlInItsOwnSchema() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatThrownBy(() -> runtime.jdbc().sql("CREATE TABLE exam_catalog.sneaky (id int)").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> runtime.jdbc().sql("ALTER TABLE exam_catalog.exam_definition ADD COLUMN sneaky text").update())
          .hasStackTraceContaining("must be owner");
    }
  }

  @Test
  void theMigrationRoleAndTheRuntimeRoleAreDistinctIdentities() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      String migrationRole = JdbcClient.create(p.ownerConnection()).sql("SELECT current_user").query(String.class).single();
      String runtimeRole = runtime.jdbc().sql("SELECT current_user").query(String.class).single();
      assertThat(migrationRole).isNotEqualTo(runtimeRole);
      assertThat(migrationRole).startsWith("exca_owner_");
      assertThat(runtimeRole).isEqualTo(ExamCatalogProvisioning.RUNTIME_ROLE);
    }
  }

  @Test
  void theRuntimeRoleCannotReachSiblingContextTables() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      for (String table : new String[] {"public.platform_outbox", "account_lifecycle.account_standing", "curriculum_registry.curriculum_version"}) {
        assertThatThrownBy(() -> runtime.jdbc().sql("SELECT * FROM " + table).query().listOfRows())
            .as("no cross-context read of %s", table)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void aForeignRoleCannotReachTheExamCatalogTables() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated()) {
      String foreignRole = "exca_foreign_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_pw";
      PostgresSupport.execAdmin("CREATE ROLE " + foreignRole + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource foreign = p.poolAs(foreignRole, pw)) {
        JdbcClient jdbc = JdbcClient.create(foreign);
        assertThatThrownBy(() -> jdbc.sql("SELECT * FROM exam_catalog.exam_definition").query().listOfRows())
            .hasStackTraceContaining("permission denied");
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  @Test
  void aDatabaseWithNoRuntimeRoleStillMigratesCleanlyV010GrantIsASafeNoOp() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'exam_catalog'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }
}
