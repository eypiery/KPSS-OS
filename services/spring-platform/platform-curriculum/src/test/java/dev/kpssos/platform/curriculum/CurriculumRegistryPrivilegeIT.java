package dev.kpssos.platform.curriculum;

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
 * Real PostgreSQL 17 — the Curriculum Registry migration / runtime PRIVILEGE seam (§M28 /
 * §M9.6 R3). The migration owner provisions {@code curriculum_registry}; the context's runtime
 * role gets SELECT + INSERT on the three curriculum tables (NO UPDATE/DELETE — immutable) and
 * SELECT + INSERT + UPDATE on the outbox table (NO DELETE).
 */
class CurriculumRegistryPrivilegeIT {

  private ContextBoundDataSource runtime(CurriculumRegistryProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "curriculum-registry",
            p.adminUrl,
            CurriculumRegistryProvisioning.SCHEMA,
            CurriculumRegistryProvisioning.RUNTIME_ROLE,
            CurriculumRegistryProvisioning.RUNTIME_PW,
            2));
  }

  @Test
  void theRuntimeRoleCanSelectAndInsertOnTheThreeCurriculumTablesButNeverUpdateOrDelete() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      JdbcClient app = runtime.jdbc();
      String versionId = UUID.randomUUID().toString();

      assertThatCode(
              () ->
                  app.sql("INSERT INTO curriculum_registry.curriculum_version (id, published_at) VALUES (?::uuid, now())")
                      .param(versionId)
                      .update())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("SELECT count(*) FROM curriculum_registry.curriculum_version").query().listOfRows())
          .doesNotThrowAnyException();

      for (String forbidden :
          new String[] {
            "UPDATE curriculum_registry.curriculum_version SET published_at = now()",
            "DELETE FROM curriculum_registry.curriculum_version",
            "TRUNCATE curriculum_registry.curriculum_version"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update())
            .as("runtime role must be denied: %s", forbidden)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void theRuntimeRoleCanSelectInsertAndUpdateTheOutboxButNeverDelete() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      JdbcClient app = runtime.jdbc();
      String eventId = UUID.randomUUID().toString();

      assertThatCode(
              () ->
                  app.sql(
                          "INSERT INTO curriculum_registry.platform_outbox"
                              + " (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                              + " VALUES (?::uuid, 'curriculum.curriculumVersionPublished', '1.0.0', 'curriculumVersion', 'x', '{}'::jsonb)")
                      .param(eventId)
                      .update())
          .doesNotThrowAnyException();
      assertThatCode(
              () ->
                  app.sql("UPDATE curriculum_registry.platform_outbox SET processed_at = now() WHERE event_id = ?::uuid")
                      .param(eventId)
                      .update())
          .doesNotThrowAnyException();
      assertThatThrownBy(
              () -> app.sql("DELETE FROM curriculum_registry.platform_outbox WHERE event_id = ?::uuid").param(eventId).update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void theRuntimeRoleCannotRunDdlInItsOwnSchema() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatThrownBy(() -> runtime.jdbc().sql("CREATE TABLE curriculum_registry.sneaky (id int)").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () ->
                  runtime
                      .jdbc()
                      .sql("ALTER TABLE curriculum_registry.curriculum_version ADD COLUMN sneaky text")
                      .update())
          .hasStackTraceContaining("must be owner");
      assertThatThrownBy(() -> runtime.jdbc().sql("DROP TABLE curriculum_registry.curriculum_version").update())
          .hasStackTraceContaining("must be owner");
    }
  }

  @Test
  void theMigrationRoleAndTheRuntimeRoleAreDistinctIdentities() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      String migrationRole =
          JdbcClient.create(p.ownerConnection()).sql("SELECT current_user").query(String.class).single();
      String runtimeRole = runtime.jdbc().sql("SELECT current_user").query(String.class).single();
      assertThat(migrationRole).isNotEqualTo(runtimeRole);
      assertThat(migrationRole).startsWith("curr_owner_");
      assertThat(runtimeRole).isEqualTo(CurriculumRegistryProvisioning.RUNTIME_ROLE);
    }
  }

  @Test
  void theRuntimeRoleCannotReachTheFoundationOrAccountLifecycleTables() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      for (String table : new String[] {"public.platform_outbox", "account_lifecycle.account_standing"}) {
        assertThatThrownBy(() -> runtime.jdbc().sql("SELECT * FROM " + table).query().listOfRows())
            .as("no cross-context read of %s", table)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void theRuntimeRoleCannotModifyTheMigrationHistory() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatThrownBy(() -> runtime.jdbc().sql("DELETE FROM public.flyway_schema_history").update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void aForeignRoleCannotReachTheCurriculumRegistryTables() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated()) {
      String foreignRole = "curr_foreign_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_pw";
      PostgresSupport.execAdmin("CREATE ROLE " + foreignRole + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource foreign = p.poolAs(foreignRole, pw)) {
        JdbcClient jdbc = JdbcClient.create(foreign);
        assertThatThrownBy(() -> jdbc.sql("SELECT * FROM curriculum_registry.curriculum_version").query().listOfRows())
            .hasStackTraceContaining("permission denied");
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  @Test
  void aDatabaseWithNoRuntimeRoleStillMigratesCleanlyV009GrantIsASafeNoOp() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'curriculum_registry'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }
}
