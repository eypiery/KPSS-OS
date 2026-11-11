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
 * Real PostgreSQL 17 — the privilege matrix for every object V013 added (Wave 2 gaps S1 / S2 /
 * S5), as catalog facts, plus the install-ordering proof that the SAME documented owner
 * reconciliation calls still converge a role created after the migration. The pre-V013 matrix
 * ({@code Stage5PrivilegeMatrixIT}) is unchanged and still green.
 */
class V013PrivilegeMatrixIT {

  private static final String[] NEW_RUNTIME_FUNCTIONS = {
    "account_lifecycle.request_account_deletion(uuid,bigint,text)",
    "account_lifecycle.claim_account_event_outbox(integer)",
    "account_lifecycle.mark_account_event_outbox_processed(uuid)",
    "account_lifecycle.mark_account_event_outbox_failed(uuid,text)",
    "account_lifecycle.consume_account_registration(text,uuid,uuid,text,text)"
  };

  private static final String[] INTERNAL_FUNCTIONS = {
    "account_lifecycle.transition_standing_with_event(uuid,bigint,text,text,text)",
    "account_lifecycle.append_account_status_changed(uuid,text,bigint,text)",
    "account_lifecycle.append_account_deletion_requested(uuid,text)",
    "account_lifecycle.consume_account_registration_core(text,uuid,uuid,text,text)",
    "account_lifecycle.status_change_discriminator(text)",
    "account_lifecycle.account_event_correlation_id(text)",
    "account_lifecycle.account_event_occurred_at()"
  };

  private static boolean fn(JdbcClient owner, String role, String signature) {
    return Boolean.TRUE.equals(
        owner.sql("SELECT has_function_privilege(?, ?, 'EXECUTE')").params(role, signature).query(Boolean.class).single());
  }

  private static boolean table(JdbcClient owner, String role, String privilege) {
    return Boolean.TRUE.equals(
        owner.sql("SELECT has_table_privilege(?, 'account_lifecycle.outbox', ?)").params(role, privilege).query(Boolean.class).single());
  }

  @Test
  void everyV013CapabilityIsHeldByExactlyTheRuntimeRole() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String foreign = "acct_foreign_v013_" + Long.toHexString(System.nanoTime());
      PostgresSupport.execAdmin("CREATE ROLE " + foreign + " LOGIN PASSWORD 'syn_foreign_v013_pw'");
      try {
        JdbcClient owner = JdbcClient.create(p.ownerConnection());
        Map<String, Boolean> expectedForNewFunctions = new LinkedHashMap<>();
        expectedForNewFunctions.put(AccountLifecycleProvisioning.RUNTIME_ROLE, true);
        expectedForNewFunctions.put(AccountLifecycleProvisioning.BACKFILL_ROLE, false);
        expectedForNewFunctions.put("public", false);
        expectedForNewFunctions.put(foreign, false);
        expectedForNewFunctions.put(p.ownerRole, true);

        int cells = 0;
        for (Map.Entry<String, Boolean> role : expectedForNewFunctions.entrySet()) {
          for (String signature : NEW_RUNTIME_FUNCTIONS) {
            assertThat(fn(owner, role.getKey(), signature)).as("%s EXECUTE %s", role.getKey(), signature).isEqualTo(role.getValue());
            cells++;
          }
          for (String signature : INTERNAL_FUNCTIONS) {
            boolean expected = role.getKey().equals(p.ownerRole);
            assertThat(fn(owner, role.getKey(), signature)).as("%s EXECUTE internal %s", role.getKey(), signature).isEqualTo(expected);
            cells++;
          }
          if (!role.getKey().equals(p.ownerRole)) {
            for (String privilege : new String[] {"INSERT", "UPDATE", "DELETE", "TRUNCATE"}) {
              assertThat(table(owner, role.getKey(), privilege)).as("%s %s outbox", role.getKey(), privilege).isFalse();
              cells++;
            }
          }
        }
        assertThat(cells).isEqualTo(5 * (NEW_RUNTIME_FUNCTIONS.length + INTERNAL_FUNCTIONS.length) + 4 * 4);
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreign);
      }
    }
  }

  @Test
  void aRoleCreatedAfterMigrationIsConvergedByTheSameDocumentedOwnerReconcilers() {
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
        try (ContextBoundDataSource ds = runtimeOf(p)) {
          assertThatCode(() -> new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
          assertThatCode(() -> dev.kpssos.platform.account.shadow.RegistrationShadowRuntimeGuard.verify(ds.dataSource()))
              .doesNotThrowAnyException();
        }
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + AccountLifecycleProvisioning.RUNTIME_ROLE);
      }
    }
  }

  @Test
  void theStartupGuardFailsClosedWhenARuntimeCanCallAnInternalHelperDirectly() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource ds = runtimeOf(p)) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      owner.sql("GRANT EXECUTE ON FUNCTION account_lifecycle.append_account_status_changed(uuid, text, bigint, text) TO "
              + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      // the guard reconciles first (which revokes it again) -> passes
      assertThatCode(() -> new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
      assertThat(fn(owner, AccountLifecycleProvisioning.RUNTIME_ROLE, INTERNAL_FUNCTIONS[1])).isFalse();

      // with the reconciler unavailable, the excess grant is rejected, not accepted
      owner.sql("GRANT EXECUTE ON FUNCTION account_lifecycle.append_account_status_changed(uuid, text, bigint, text) TO "
              + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      owner.sql("REVOKE EXECUTE ON FUNCTION account_lifecycle.reconcile_runtime_privileges() FROM " + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      org.assertj.core.api.Assertions.assertThatThrownBy(() -> new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce())
          .isInstanceOf(dev.kpssos.platform.foundation.persistence.PlatformConfigurationException.class);
    }
  }

  private static ContextBoundDataSource runtimeOf(AccountLifecycleProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "account-lifecycle",
            p.adminUrl,
            AccountLifecycleProvisioning.SCHEMA,
            AccountLifecycleProvisioning.RUNTIME_ROLE,
            AccountLifecycleProvisioning.RUNTIME_PW,
            2));
  }
}
