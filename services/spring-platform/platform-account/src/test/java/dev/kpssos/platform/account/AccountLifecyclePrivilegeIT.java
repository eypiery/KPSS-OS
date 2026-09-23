package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Account Lifecycle migration / runtime PRIVILEGE seam after the
 * W2-B DB-enforced mutation boundary (V004, W2_B_AUDIT_COMPLETENESS_BYPASS). The migration
 * owner provisions {@code account_lifecycle}; the context's runtime role can do ONLY
 * {@code SELECT} + {@code EXECUTE} on the two sanctioned SECURITY DEFINER primitives — no
 * raw authoritative-standing / audit DML at all.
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
  void theRuntimeRoleCanOnlySelectAndExecuteTheSanctionedPrimitives() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      JdbcClient app = runtime.jdbc();
      String user = UUID.randomUUID().toString();

      // ALLOWED — the two SECURITY DEFINER primitives.
      assertThatCode(
              () ->
                  app.sql("SELECT * FROM account_lifecycle.bootstrap_active_standing(?::uuid, 'bootstrap')")
                      .param(user)
                      .query()
                      .listOfRows())
          .doesNotThrowAnyException();
      assertThatCode(
              () ->
                  app.sql("SELECT * FROM account_lifecycle.apply_standing_transition(?::uuid, 0, 'suspended', 'x')")
                      .param(user)
                      .query()
                      .listOfRows())
          .doesNotThrowAnyException();
      // ALLOWED — SELECT on both tables.
      assertThatCode(
              () -> app.sql("SELECT count(*) FROM account_lifecycle.account_standing").query().listOfRows())
          .doesNotThrowAnyException();
      assertThatCode(
              () ->
                  app.sql("SELECT count(*) FROM account_lifecycle.account_standing_transition").query().listOfRows())
          .doesNotThrowAnyException();

      // DENIED — every raw authoritative / audit DML path.
      for (String forbidden :
          new String[] {
            "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), 'active')",
            "UPDATE account_lifecycle.account_standing SET standing = 'terminated'",
            "UPDATE account_lifecycle.account_standing SET status_version = 999",
            "DELETE FROM account_lifecycle.account_standing",
            "INSERT INTO account_lifecycle.account_standing_transition"
                + " (user_id, new_standing, status_version, reason) VALUES (gen_random_uuid(), 'terminated', 7, 'forged')",
            "UPDATE account_lifecycle.account_standing_transition SET reason = 'x'",
            "DELETE FROM account_lifecycle.account_standing_transition",
            "TRUNCATE account_lifecycle.account_standing"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update())
            .as("runtime role must be denied: %s", forbidden)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void theRuntimeRoleCanOnlySelectAndExecuteTheSanctionedStaffAllowlistPrimitives() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      JdbcClient app = runtime.jdbc();
      String user = UUID.randomUUID().toString();

      // ALLOWED — the two SECURITY DEFINER primitives (V008).
      assertThatCode(
              () ->
                  app.sql(
                          "SELECT * FROM account_lifecycle.grant_staff_allowlist_standing(?::uuid, 'test-actor', 'test-grant')")
                      .param(user)
                      .query()
                      .listOfRows())
          .doesNotThrowAnyException();
      assertThatCode(
              () ->
                  app.sql(
                          "SELECT * FROM account_lifecycle.revoke_staff_allowlist_standing(?::uuid, 0, 'test-actor', 'test-revoke')")
                      .param(user)
                      .query()
                      .listOfRows())
          .doesNotThrowAnyException();
      // ALLOWED — SELECT on all three new objects.
      assertThatCode(
              () -> app.sql("SELECT count(*) FROM account_lifecycle.staff_allowlist_entry").query().listOfRows())
          .doesNotThrowAnyException();
      assertThatCode(
              () ->
                  app.sql("SELECT count(*) FROM account_lifecycle.staff_allowlist_transition").query().listOfRows())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("SELECT count(*) FROM account_lifecycle.outbox").query().listOfRows())
          .doesNotThrowAnyException();

      // DENIED — every raw DML path on the new tables, including physical deletion of an entry
      // (logical revocation only) and any rewrite/erasure of the outbox audit-intent row.
      for (String forbidden :
          new String[] {
            "INSERT INTO account_lifecycle.staff_allowlist_entry (user_id, standing) VALUES (gen_random_uuid(), 'active')",
            "UPDATE account_lifecycle.staff_allowlist_entry SET standing = 'active'",
            "UPDATE account_lifecycle.staff_allowlist_entry SET status_version = 999",
            "DELETE FROM account_lifecycle.staff_allowlist_entry",
            "INSERT INTO account_lifecycle.staff_allowlist_transition"
                + " (user_id, new_standing, status_version, actor_reference, reason)"
                + " VALUES (gen_random_uuid(), 'active', 7, 'forged', 'forged')",
            "UPDATE account_lifecycle.staff_allowlist_transition SET reason = 'x'",
            "DELETE FROM account_lifecycle.staff_allowlist_transition",
            "TRUNCATE account_lifecycle.staff_allowlist_entry",
            "INSERT INTO account_lifecycle.outbox"
                + " (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                + " VALUES (gen_random_uuid(), 'forged', '1', 'staff_allowlist_entry', 'x', '{}'::jsonb)",
            "UPDATE account_lifecycle.outbox SET processed_at = now()",
            "DELETE FROM account_lifecycle.outbox",
            "TRUNCATE account_lifecycle.outbox"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update())
            .as("runtime role must be denied: %s", forbidden)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void aForeignRoleCannotReachTheStaffAllowlistTablesOrPrimitives() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String foreignRole = "acct_foreign_sa_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_pw";
      dev.kpssos.platform.foundation.testsupport.PostgresSupport.execAdmin(
          "CREATE ROLE " + foreignRole + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource foreign = p.poolAs(foreignRole, pw)) {
        JdbcClient jdbc = JdbcClient.create(foreign);
        assertThatThrownBy(
                () -> jdbc.sql("SELECT * FROM account_lifecycle.staff_allowlist_entry").query().listOfRows())
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(() -> jdbc.sql("SELECT * FROM account_lifecycle.outbox").query().listOfRows())
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(
                () ->
                    jdbc.sql(
                            "SELECT * FROM account_lifecycle.grant_staff_allowlist_standing(gen_random_uuid(), 'x', 'x')")
                        .query()
                        .listOfRows())
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(
                () ->
                    jdbc.sql(
                            "SELECT account_lifecycle.reconcile_staff_allowlist_privileges()")
                        .query()
                        .listOfRows())
            .hasStackTraceContaining("permission denied");
      } finally {
        dev.kpssos.platform.foundation.testsupport.PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  @Test
  void theRuntimeRoleStillCannotReachTheFoundationPublicOutboxForStaffAllowlistWrites() {
    // Re-verification, scoped to this round's own change: the staff allow-list's audit intent
    // must never land in the shared public.platform_outbox — only in the context-owned
    // account_lifecycle.outbox (V008). theRuntimeRoleCannotReachTheFoundationPublicTables()
    // already proves the general fence; this test proves it specifically for the new capability.
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatThrownBy(
              () ->
                  runtime
                      .jdbc()
                      .sql(
                          "INSERT INTO public.platform_outbox"
                              + " (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                              + " VALUES (gen_random_uuid(), 'staff_allowlist.granted', '1', 'staff_allowlist_entry', 'x', '{}'::jsonb)")
                      .update())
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
              () ->
                  runtime.jdbc().sql("ALTER TABLE account_lifecycle.account_standing ADD COLUMN sneaky text").update())
          .hasStackTraceContaining("must be owner");
      assertThatThrownBy(() -> runtime.jdbc().sql("DROP TABLE account_lifecycle.account_standing_transition").update())
          .hasStackTraceContaining("must be owner");
    }
  }

  @Test
  void theRuntimeRoleCannotAdministerPrivilegesOrCreateRoles() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      JdbcClient app = runtime.jdbc();
      // A self-GRANT by a role without the privilege + grant option is a PostgreSQL no-op
      // (a warning, not an error) — the important thing is it CANNOT actually widen itself.
      app.sql("GRANT INSERT ON account_lifecycle.account_standing TO " + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      assertThat(
              app.sql(
                      "SELECT has_table_privilege('"
                          + AccountLifecycleProvisioning.RUNTIME_ROLE
                          + "', 'account_lifecycle.account_standing', 'INSERT')")
                  .query(Boolean.class)
                  .single())
          .as("the self-GRANT did not take effect")
          .isFalse();

      assertThatThrownBy(() -> app.sql("CREATE ROLE kpss_sneaky LOGIN").update())
          .hasStackTraceContaining("permission denied");

      // It CAN call the reconciler, but the fixed body only ever converges to the minimal
      // set — no raw DML appears.
      assertThatCode(() -> app.sql("SELECT account_lifecycle.reconcile_runtime_privileges()").query().listOfRows())
          .doesNotThrowAnyException();
      assertThatThrownBy(
              () ->
                  app.sql(
                          "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), 'active')")
                      .update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test
  void theRuntimeRoleCannotModifyTheMigrationHistory() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatThrownBy(() -> runtime.jdbc().sql("DELETE FROM public.flyway_schema_history").update())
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
                () -> runtime.jdbc().sql("INSERT INTO public." + table + " DEFAULT VALUES").update())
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
  void aForeignRoleCannotReachTheAccountLifecycleTablesOrPrimitives() {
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
                    jdbc.sql("SELECT * FROM account_lifecycle.bootstrap_active_standing(gen_random_uuid(), 'x')")
                        .query()
                        .listOfRows())
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(
                () ->
                    jdbc.sql(
                            "SELECT * FROM account_lifecycle.apply_standing_transition(gen_random_uuid(), 0, 'active', 'x')")
                        .query()
                        .listOfRows())
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(
                () -> jdbc.sql("SELECT account_lifecycle.reconcile_runtime_privileges()").query().listOfRows())
            .hasStackTraceContaining("permission denied");
      } finally {
        dev.kpssos.platform.foundation.testsupport.PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  @Test
  void aDatabaseWithNoRuntimeRoleStillMigratesCleanlyV003AndV004GrantsAreSafeNoOps() {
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
