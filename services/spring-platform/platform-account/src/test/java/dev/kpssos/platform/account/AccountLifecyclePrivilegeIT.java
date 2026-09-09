package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Account Lifecycle migration / runtime PRIVILEGE seam
 * (§M28 / §M9.6 R3). The migration owner provisions {@code account_lifecycle}; the context's
 * runtime role can do ONLY its required DML and nothing else.
 */
class AccountLifecyclePrivilegeIT {

  private ContextBoundDataSource runtime(AccountLifecycleProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "account-lifecycle",
            p.adminUrl,
            AccountLifecycleProvisioning.SCHEMA,
            AccountLifecycleProvisioning.RUNTIME_ROLE,
            AccountLifecycleProvisioning.RUNTIME_PW,
            2));
  }

  @Test
  void theMigrationOwnerProvisionsTheSchemaAndTheRuntimeRoleIsAutoGrantedByV003() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      // The runtime role can do its required DML on account_standing.
      String user = UUID.randomUUID().toString();
      runtime.jdbc().sql("INSERT INTO account_standing (user_id, standing) VALUES (?::uuid, 'active')").param(user).update();
      runtime.jdbc().sql("UPDATE account_standing SET standing = 'suspended' WHERE user_id = ?::uuid").param(user).update();
      assertThat(runtime.jdbc().sql("SELECT standing FROM account_standing WHERE user_id = ?::uuid").param(user).query(String.class).single())
          .isEqualTo("suspended");
      runtime.jdbc().sql("DELETE FROM account_standing WHERE user_id = ?::uuid").param(user).update();

      // ... and SELECT + INSERT (only) on the append-only audit table.
      runtime.jdbc()
          .sql(
              "INSERT INTO account_standing_transition (user_id, previous_standing, new_standing, status_version, reason)"
                  + " VALUES (?::uuid, NULL, 'active', 0, 'bootstrap')")
          .param(user)
          .update();
      assertThat(runtime.jdbc().sql("SELECT count(*)::int FROM account_standing_transition").query(Integer.class).single())
          .isEqualTo(1);
    }
  }

  @Test
  void theRuntimeRoleCannotUpdateOrDeleteAuditHistory() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      String user = UUID.randomUUID().toString();
      runtime.jdbc()
          .sql(
              "INSERT INTO account_standing_transition (user_id, previous_standing, new_standing, status_version, reason)"
                  + " VALUES (?::uuid, NULL, 'active', 0, 'bootstrap')")
          .param(user)
          .update();

      assertThatThrownBy(
              () -> runtime.jdbc().sql("UPDATE account_standing_transition SET reason = 'x'").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () -> runtime.jdbc().sql("DELETE FROM account_standing_transition").update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void theRuntimeRoleCannotRunDdlInItsOwnSchema() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatThrownBy(() -> runtime.jdbc().sql("CREATE TABLE account_lifecycle.sneaky (id int)").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () -> runtime.jdbc().sql("ALTER TABLE account_standing ADD COLUMN sneaky text").update())
          .hasStackTraceContaining("must be owner");
      assertThatThrownBy(() -> runtime.jdbc().sql("DROP TABLE account_standing_transition").update())
          .hasStackTraceContaining("must be owner");
    }
  }

  @Test
  void theRuntimeRoleCannotModifyTheMigrationHistory() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      // search_path is account_lifecycle, so flyway_schema_history (in public) is not even
      // visible unqualified; fully-qualified it is still refused.
      assertThatThrownBy(
              () -> runtime.jdbc().sql("DELETE FROM public.flyway_schema_history").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () -> runtime.jdbc().sql("UPDATE public.flyway_schema_history SET success = false").update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void theRuntimeRoleCannotReachTheFoundationPublicTables() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      for (String table : new String[] {"platform_outbox", "platform_work_queue", "platform_idempotency_key"}) {
        assertThatThrownBy(() -> runtime.jdbc().sql("SELECT * FROM public." + table).query().listOfRows())
            .as("no cross-context read of public.%s", table)
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(
                () ->
                    runtime
                        .jdbc()
                        .sql("INSERT INTO public." + table + " DEFAULT VALUES")
                        .update())
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void theMigrationRoleAndTheRuntimeRoleAreDistinctIdentities() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      String migrationRole =
          JdbcClient.create(p.ownerConnection()).sql("SELECT current_user").query(String.class).single();
      String runtimeRole = runtime.jdbc().sql("SELECT current_user").query(String.class).single();
      assertThat(migrationRole).isNotEqualTo(runtimeRole);
      assertThat(migrationRole).startsWith("acct_owner_");
      assertThat(runtimeRole).isEqualTo(AccountLifecycleProvisioning.RUNTIME_ROLE);
    }
  }

  @Test
  void aForeignContextRuntimeRoleCannotReachTheAccountLifecycleTables() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String foreignRole = "acct_foreign_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_pw";
      dev.kpssos.platform.foundation.testsupport.PostgresSupport.execAdmin(
          "CREATE ROLE " + foreignRole + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource foreign = p.poolAs(foreignRole, pw)) {
        JdbcClient jdbc = JdbcClient.create(foreign);
        assertThatThrownBy(() -> jdbc.sql("SELECT * FROM account_lifecycle.account_standing").query().listOfRows())
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(
                () ->
                    jdbc.sql(
                            "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), 'active')")
                        .update())
            .hasStackTraceContaining("permission denied");
      } finally {
        dev.kpssos.platform.foundation.testsupport.PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  @Test
  void aDatabaseWithNoRuntimeRoleStillMigratesCleanlyV003GrantIsASafeNoOp() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'account_lifecycle'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }
}
