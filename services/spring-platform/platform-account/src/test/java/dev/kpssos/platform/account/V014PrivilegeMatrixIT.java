package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the privilege matrix for every object V014 added (W2-OWN-1 / W2-OWN-2, decided 2026-11-11 by
 * delegated owner authority), as catalog facts, plus the install-ordering proof that the SAME documented owner
 * reconciliation calls converge a runtime role created after the migration. The V013 matrix is unchanged and still green.
 *
 * <p>V015 (W2-OWN-5, decided 2026-11-11 by delegated owner authority) dropped four V014 objects — the row-reading
 * {@code cancel_account_deletion(uuid,bigint,text)} / {@code terminate_expired_account_deletion(uuid,bigint,text)}, the
 * {@code deletion_grace_period()} helper and the never-seeded {@code account_deletion_policy} table — and replaced the two
 * primitives with window-argument overloads. Those are pinned (and the four objects proven absent) by
 * {@link V015PrivilegeMatrixIT}; this matrix covers every V014 object that still exists.
 */
class V014PrivilegeMatrixIT {

  private static final String[] NEW_RUNTIME_FUNCTIONS = {
    "account_lifecycle.terminate_account_by_staff(uuid,bigint,uuid,text)",
    "account_lifecycle.change_account_restriction(uuid,bigint,text,text,uuid,text)"
  };

  private static final String[] INTERNAL_FUNCTIONS = {
    "account_lifecycle.transition_standing_audited(uuid,bigint,text,text,text,text)",
    "account_lifecycle.append_account_deletion_cancelled(uuid,text,bigint,text)",
    "account_lifecycle.append_account_restrictions_changed(uuid,text,text,text[],bigint)",
    "account_lifecycle.standing_transition_permitted(text,text)",
    "account_lifecycle.latest_deletion_request(uuid)",
    "account_lifecycle.account_globally_locked(uuid)",
    "account_lifecycle.active_staff_principal(uuid)"
  };

  private static final String[] NEW_TABLES = {
    "account_lifecycle.account_restriction",
    "account_lifecycle.account_restriction_transition"
  };

  private static boolean fn(JdbcClient owner, String role, String signature) {
    return Boolean.TRUE.equals(
        owner.sql("SELECT has_function_privilege(?, ?, 'EXECUTE')").params(role, signature).query(Boolean.class).single());
  }

  private static boolean table(JdbcClient owner, String role, String table, String privilege) {
    return Boolean.TRUE.equals(
        owner.sql("SELECT has_table_privilege(?, ?, ?)").params(role, table, privilege).query(Boolean.class).single());
  }

  @Test
  void everyV014CapabilityIsHeldByExactlyTheRuntimeRole_andTheTablesAreReadOnlyForIt() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String foreign = "acct_foreign_v014_" + Long.toHexString(System.nanoTime());
      PostgresSupport.execAdmin("CREATE ROLE " + foreign + " LOGIN PASSWORD 'syn_foreign_v014_pw'");
      try {
        JdbcClient owner = JdbcClient.create(p.ownerConnection());
        Map<String, Boolean> runtimeOnly = new LinkedHashMap<>();
        runtimeOnly.put(AccountLifecycleProvisioning.RUNTIME_ROLE, true);
        runtimeOnly.put(AccountLifecycleProvisioning.BACKFILL_ROLE, false);
        runtimeOnly.put("public", false);
        runtimeOnly.put(foreign, false);

        int cells = 0;
        for (Map.Entry<String, Boolean> role : runtimeOnly.entrySet()) {
          for (String signature : NEW_RUNTIME_FUNCTIONS) {
            assertThat(fn(owner, role.getKey(), signature)).as("%s EXECUTE %s", role.getKey(), signature).isEqualTo(role.getValue());
            cells++;
          }
          for (String signature : INTERNAL_FUNCTIONS) {
            assertThat(fn(owner, role.getKey(), signature)).as("%s EXECUTE internal %s", role.getKey(), signature).isFalse();
            cells++;
          }
          for (String t : NEW_TABLES) {
            assertThat(table(owner, role.getKey(), t, "SELECT")).as("%s SELECT %s", role.getKey(), t).isEqualTo(role.getValue());
            cells++;
            for (String privilege : new String[] {"INSERT", "UPDATE", "DELETE", "TRUNCATE"}) {
              assertThat(table(owner, role.getKey(), t, privilege)).as("%s %s %s", role.getKey(), privilege, t).isFalse();
              cells++;
            }
          }
        }
        assertThat(cells).isEqualTo(4 * (NEW_RUNTIME_FUNCTIONS.length + INTERNAL_FUNCTIONS.length + NEW_TABLES.length * 5));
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
        for (String signature : NEW_RUNTIME_FUNCTIONS) {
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
  void theStartupGuardFailsClosedWhenARuntimeCanWriteARestrictionTable_andTheReconcilerIsUnavailable() {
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
      owner.sql("GRANT INSERT ON account_lifecycle.account_restriction TO " + AccountLifecycleProvisioning.RUNTIME_ROLE).update();
      // the guard reconciles first (which revokes it again) -> passes
      assertThatCode(() -> new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
      assertThat(table(owner, AccountLifecycleProvisioning.RUNTIME_ROLE, "account_lifecycle.account_restriction", "INSERT")).isFalse();

      owner.sql("GRANT INSERT ON account_lifecycle.account_restriction TO " + AccountLifecycleProvisioning.RUNTIME_ROLE).update();
      owner.sql("REVOKE EXECUTE ON FUNCTION account_lifecycle.reconcile_runtime_privileges() FROM " + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      org.assertj.core.api.Assertions.assertThatThrownBy(() -> new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce())
          .isInstanceOf(dev.kpssos.platform.foundation.persistence.PlatformConfigurationException.class);
    }
  }
}
