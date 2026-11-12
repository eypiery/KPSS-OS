package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — V015 (owner decision W2-OWN-5, decided 2026-11-11 by delegated owner authority: the deletion grace
 * window is the validated configuration value, 30 days by default) as catalog facts: the two window-argument primitives
 * are held by exactly the runtime role, the window-bound helper by nobody, the four retired V014 objects no longer exist
 * (so no second, divergent window source can be written or read), and the SAME documented owner reconciliation calls
 * converge a runtime role created after the migration.
 */
class V015PrivilegeMatrixIT {

  private static final String[] RUNTIME_FUNCTIONS = {
    "account_lifecycle.cancel_account_deletion(uuid,bigint,text,integer)",
    "account_lifecycle.terminate_expired_account_deletion(uuid,bigint,text,integer)"
  };

  private static final String[] INTERNAL_FUNCTIONS = {"account_lifecycle.deletion_grace_window(integer)"};

  private static final String[] RETIRED_FUNCTIONS = {
    "account_lifecycle.cancel_account_deletion(uuid,bigint,text)",
    "account_lifecycle.terminate_expired_account_deletion(uuid,bigint,text)",
    "account_lifecycle.deletion_grace_period()"
  };

  private static boolean fn(JdbcClient owner, String role, String signature) {
    return Boolean.TRUE.equals(
        owner.sql("SELECT has_function_privilege(?, ?, 'EXECUTE')").params(role, signature).query(Boolean.class).single());
  }

  @Test
  void theRetiredV014WindowSourceIsGone_noTableNoHelperNoRowReadingOverload() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      for (String signature : RETIRED_FUNCTIONS) {
        assertThat(owner.sql("SELECT to_regprocedure(?) IS NULL").param(signature).query(Boolean.class).single()).as(signature).isTrue();
      }
      assertThat(owner.sql("SELECT to_regclass('account_lifecycle.account_deletion_policy') IS NULL").query(Boolean.class).single())
          .as("the never-seeded V014 policy table is dropped")
          .isTrue();
      assertThat(
              owner.sql(
                      "SELECT count(*)::int FROM pg_catalog.pg_proc f JOIN pg_catalog.pg_namespace n ON n.oid = f.pronamespace"
                          + " WHERE n.nspname = 'account_lifecycle'"
                          + " AND f.proname IN ('cancel_account_deletion', 'terminate_expired_account_deletion')")
                  .query(Integer.class)
                  .single())
          .as("exactly one overload of each primitive remains: the window-argument one")
          .isEqualTo(2);
    }
  }

  @Test
  void everyV015CapabilityIsHeldByExactlyTheRuntimeRole_andTheHelperByNobody() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String foreign = "acct_foreign_v015_" + Long.toHexString(System.nanoTime());
      PostgresSupport.execAdmin("CREATE ROLE " + foreign + " LOGIN PASSWORD 'syn_foreign_v015_pw'");
      try {
        JdbcClient owner = JdbcClient.create(p.ownerConnection());
        Map<String, Boolean> runtimeOnly = new LinkedHashMap<>();
        runtimeOnly.put(AccountLifecycleProvisioning.RUNTIME_ROLE, true);
        runtimeOnly.put(AccountLifecycleProvisioning.BACKFILL_ROLE, false);
        runtimeOnly.put("public", false);
        runtimeOnly.put(foreign, false);

        int cells = 0;
        for (Map.Entry<String, Boolean> role : runtimeOnly.entrySet()) {
          for (String signature : RUNTIME_FUNCTIONS) {
            assertThat(fn(owner, role.getKey(), signature)).as("%s EXECUTE %s", role.getKey(), signature).isEqualTo(role.getValue());
            cells++;
          }
          for (String signature : INTERNAL_FUNCTIONS) {
            assertThat(fn(owner, role.getKey(), signature)).as("%s EXECUTE internal %s", role.getKey(), signature).isFalse();
            cells++;
          }
        }
        assertThat(cells).isEqualTo(4 * (RUNTIME_FUNCTIONS.length + INTERNAL_FUNCTIONS.length));
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreign);
      }
    }
  }

  @Test
  void aRoleCreatedAfterMigrationIsConvergedByTheSameDocumentedOwnerReconcilers_andTheGuardPasses() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      PostgresSupport.execAdmin(
          "CREATE ROLE " + AccountLifecycleProvisioning.RUNTIME_ROLE + " LOGIN PASSWORD '" + AccountLifecycleProvisioning.RUNTIME_PW + "'");
      try {
        p.reconcileRuntimePrivilegesAsOwner();
        p.reconcileStaffAllowlistPrivilegesAsOwner();
        p.reconcileShadowPrivilegesAsOwner();
        JdbcClient owner = JdbcClient.create(p.ownerConnection());
        for (String signature : RUNTIME_FUNCTIONS) {
          assertThat(fn(owner, AccountLifecycleProvisioning.RUNTIME_ROLE, signature)).as(signature).isTrue();
        }
        for (String signature : INTERNAL_FUNCTIONS) {
          assertThat(fn(owner, AccountLifecycleProvisioning.RUNTIME_ROLE, signature)).as(signature).isFalse();
        }
        try (ContextBoundDataSource ds =
            ContextBoundDataSource.create(
                new ContextBoundDataSource.Spec(
                    "account-lifecycle",
                    p.adminUrl,
                    AccountLifecycleProvisioning.SCHEMA,
                    AccountLifecycleProvisioning.RUNTIME_ROLE,
                    AccountLifecycleProvisioning.RUNTIME_PW,
                    2))) {
          assertThatCode(() -> new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
        }
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + AccountLifecycleProvisioning.RUNTIME_ROLE);
      }
    }
  }

  @Test
  void theStartupGuardRepairsOrFailsClosedWhenTheRuntimeCanExecuteTheInternalWindowHelper() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource ds =
            ContextBoundDataSource.create(
                new ContextBoundDataSource.Spec(
                    "account-lifecycle",
                    p.adminUrl,
                    AccountLifecycleProvisioning.SCHEMA,
                    AccountLifecycleProvisioning.RUNTIME_ROLE,
                    AccountLifecycleProvisioning.RUNTIME_PW,
                    2))) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      String grant = "GRANT EXECUTE ON FUNCTION account_lifecycle.deletion_grace_window(integer) TO " + AccountLifecycleProvisioning.RUNTIME_ROLE;
      owner.sql(grant).update();
      // the guard reconciles first (which revokes it again) -> passes
      assertThatCode(() -> new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
      assertThat(fn(owner, AccountLifecycleProvisioning.RUNTIME_ROLE, INTERNAL_FUNCTIONS[0])).isFalse();

      owner.sql(grant).update();
      owner.sql("REVOKE EXECUTE ON FUNCTION account_lifecycle.reconcile_runtime_privileges() FROM " + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      assertThatThrownBy(() -> new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce())
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }
}
