package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the startup runtime-privilege gate (Wave 2 W2-B —
 * W2_B_PROVISIONING_ORDER_CONFLICT). The guard fails closed for BOTH an under-privileged AND
 * an over-privileged runtime identity; every install ordering ends deterministically.
 */
class AccountLifecycleRuntimePrivilegeGuardIT {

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

  private void guard(ContextBoundDataSource ds) {
    new AccountLifecycleRuntimePrivilegeGuard(ds, TestLoggers.noop()).enforce();
  }

  /** A — runtime role exists before V004 → canonical grants converge, guard passes. */
  @Test
  void caseA_roleBeforeMigrate_startsClean() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource ds = runtime(p)) {
      assertThatCode(() -> guard(ds)).doesNotThrowAnyException();
    }
  }

  /** B — role absent during migration → migration itself stays deterministic (V004's reconcile is a no-op). */
  @Test
  void caseB_roleAbsentDuringMigration_migrationRemainsDeterministic() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      assertThatCode(
              () ->
                  owner
                      .sql("SELECT version FROM flyway_schema_history WHERE version = '004' AND success")
                      .query(String.class)
                      .single())
          .doesNotThrowAnyException();
    }
  }

  /** C — role created AFTER migration → schema-owner reconciliation establishes canonical perms. */
  @Test
  void caseC_roleAfterMigrate_ownerReconciliationEstablishesCanonicalPermissions() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      PostgresSupport.execAdmin(
          "CREATE ROLE " + AccountLifecycleProvisioning.RUNTIME_ROLE
              + " LOGIN PASSWORD '" + AccountLifecycleProvisioning.RUNTIME_PW + "'");
      try (ContextBoundDataSource ds = runtime(p)) {
        // fail closed — the role is present but not provisioned (under-privileged)
        assertThatThrownBy(() -> guard(ds))
            .isInstanceOf(PlatformConfigurationException.class)
            .hasMessageContaining("reconcile_runtime_privileges");

        // the deterministic fix — the schema owner runs both reconcilers once (V004's
        // account-standing baseline and V008's staff-allowlist baseline; the guard now
        // verifies both since a role created after migration never received either
        // automatically, and the runtime role cannot self-reconcile a capability it has no
        // EXECUTE grant on yet).
        p.reconcileRuntimePrivilegesAsOwner();
        p.reconcileStaffAllowlistPrivilegesAsOwner();

        assertThatCode(() -> guard(ds)).doesNotThrowAnyException();
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + AccountLifecycleProvisioning.RUNTIME_ROLE);
      }
    }
  }

  /** D — a required privilege manually revoked → startup fails closed (UNDER-privileged). */
  @Test
  void caseD_requiredPrivilegeRevoked_failsClosed() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource ds = runtime(p)) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      owner
          .sql(
              "REVOKE EXECUTE ON FUNCTION account_lifecycle.bootstrap_active_standing(uuid, text) FROM "
                  + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      // the guard reconciles first (which re-GRANTs it) → then verifies → passes
      assertThatCode(() -> guard(ds)).doesNotThrowAnyException();

      // if the reconciler is ALSO unavailable, it stays failed closed
      owner
          .sql(
              "REVOKE EXECUTE ON FUNCTION account_lifecycle.reconcile_runtime_privileges() FROM "
                  + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      owner
          .sql("REVOKE SELECT ON account_lifecycle.account_standing FROM " + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      assertThatThrownBy(() -> guard(ds)).isInstanceOf(PlatformConfigurationException.class);
    }
  }

  /** E — forbidden raw DML manually granted → startup fails closed (OVER-privileged). */
  @Test
  void caseE_forbiddenRawDmlGranted_failsClosedForAnOverBroadIdentity() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource ds = runtime(p)) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      owner
          .sql("GRANT INSERT, UPDATE, DELETE ON account_lifecycle.account_standing TO "
              + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      // the guard reconciles first (which REVOKEs it again) → then verifies → passes
      assertThatCode(() -> guard(ds)).doesNotThrowAnyException();
      assertThatThrownBy(
              () ->
                  ds.jdbc()
                      .sql(
                          "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), 'active')")
                      .update())
          .hasStackTraceContaining("permission denied");

      // if the reconciler is unavailable, an over-broad grant is rejected — not accepted
      owner
          .sql("GRANT INSERT ON account_lifecycle.account_standing TO " + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      owner
          .sql(
              "REVOKE EXECUTE ON FUNCTION account_lifecycle.reconcile_runtime_privileges() FROM "
                  + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      assertThatThrownBy(() -> guard(ds))
          .as("an over-privileged runtime identity fails closed")
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }

  /** F — owner reconciliation after drift restores the exact canonical set. */
  @Test
  void caseF_ownerReconciliationAfterDriftRestoresTheCanonicalSet() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource ds = runtime(p)) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      owner
          .sql("GRANT INSERT, UPDATE ON account_lifecycle.account_standing TO "
              + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();
      owner
          .sql("REVOKE SELECT ON account_lifecycle.account_standing_transition FROM "
              + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();

      p.reconcileRuntimePrivilegesAsOwner();

      assertThatCode(() -> guard(ds)).doesNotThrowAnyException();
    }
  }

  @Test
  void anUnmigratedSchemaFailsClosed() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.rolesOnly();
        ContextBoundDataSource ds = runtime(p)) {
      assertThatThrownBy(() -> guard(ds)).isInstanceOf(PlatformConfigurationException.class);
    }
  }
}
