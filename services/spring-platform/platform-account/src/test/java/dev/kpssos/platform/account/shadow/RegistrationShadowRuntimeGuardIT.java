package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — {@link RegistrationShadowRuntimeGuard} is a VERIFY-ONLY W2-D privilege
 * check (remediation of {@code W2_D_RECONCILER_RUNTIME_SELF_REGRANT}). It fails closed when the
 * runtime capability is missing OR over-broad, and it NEVER repairs — only the schema owner
 * can, via {@code reconcile_shadow_privileges()}.
 */
class RegistrationShadowRuntimeGuardIT {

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
  void theGuardPassesOnAFreshlyMigratedDatabase() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      assertThatCode(() -> RegistrationShadowRuntimeGuard.verify(rt.dataSource())).doesNotThrowAnyException();
    }
  }

  @Test
  void theGuardFailsClosedWhenTheConsumeExecuteIsRevoked() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      owner
          .sql(
              "REVOKE EXECUTE ON FUNCTION"
                  + " account_lifecycle.consume_account_registration(text, uuid, uuid, text)"
                  + " FROM kpss_account_lifecycle_app")
          .update();

      assertThatThrownBy(() -> RegistrationShadowRuntimeGuard.verify(rt.dataSource()))
          .isInstanceOf(PlatformConfigurationException.class);

      // the guard repaired nothing
      assertThat(
              owner
                  .sql(
                      "SELECT has_function_privilege('kpss_account_lifecycle_app',"
                          + " 'account_lifecycle.consume_account_registration(text,uuid,uuid,text)', 'EXECUTE')")
                  .query(Boolean.class)
                  .single())
          .isFalse();
    }
  }

  @Test
  void theGuardFailsClosedWhenTheReceiptSelectIsRevoked() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient.create(p.ownerConnection())
          .sql("REVOKE SELECT ON account_lifecycle.account_registration_receipt FROM kpss_account_lifecycle_app")
          .update();

      assertThatThrownBy(() -> RegistrationShadowRuntimeGuard.verify(rt.dataSource()))
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }

  @Test
  void theGuardFailsClosedWhenRawReceiptInsertIsGranted() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient.create(p.ownerConnection())
          .sql("GRANT INSERT ON account_lifecycle.account_registration_receipt TO kpss_account_lifecycle_app")
          .update();

      assertThatThrownBy(() -> RegistrationShadowRuntimeGuard.verify(rt.dataSource()))
          .as("an over-broad runtime capability also fails the guard")
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }

  @Test
  void theGuardFailsClosedWhenExecuteOnTheReconcilerIsGrantedBack() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient.create(p.ownerConnection())
          .sql(
              "GRANT EXECUTE ON FUNCTION account_lifecycle.reconcile_shadow_privileges()"
                  + " TO kpss_account_lifecycle_app")
          .update();

      assertThatThrownBy(() -> RegistrationShadowRuntimeGuard.verify(rt.dataSource()))
          .as("the runtime must never hold EXECUTE on the SECURITY DEFINER reconciler")
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }
}
