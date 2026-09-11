package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W2-D remediation of {@code W2_D_RECONCILER_RUNTIME_SELF_REGRANT}
 * (M39 revocable least privilege / incident containment).
 *
 * <p>The rejected candidate granted the normal runtime role EXECUTE on the SECURITY DEFINER
 * routine {@code account_lifecycle.reconcile_shadow_privileges()}. An operator who REVOKEd the
 * runtime's {@code consume_account_registration} EXECUTE / receipt SELECT for incident
 * containment could be UNDONE by the runtime itself calling that routine. After V007 the
 * runtime holds NO EXECUTE on the reconciler — only the schema owner / migration authority can
 * repair privilege — and the runtime can VERIFY but never GRANT.
 */
class RegistrationShadowIncidentContainmentIT {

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

  private static final String CONSUME =
      "SELECT account_lifecycle.consume_account_registration('account-registration-shadow', ?::uuid, ?::uuid, 'w2d-registered')";
  private static final String RECONCILE = "SELECT account_lifecycle.reconcile_shadow_privileges()";

  @Test // 22a — the runtime has NO execute on the SECURITY DEFINER reconciler
  void theRuntimeRoleHoldsNoExecuteOnTheReconciler() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      assertThat(
              owner
                  .sql(
                      "SELECT has_function_privilege('kpss_account_lifecycle_app',"
                          + " 'account_lifecycle.reconcile_shadow_privileges()', 'EXECUTE')")
                  .query(Boolean.class)
                  .single())
          .as("V007 revoked the runtime's EXECUTE on reconcile_shadow_privileges")
          .isFalse();

      try (ContextBoundDataSource rt = runtime(p)) {
        assertThatThrownBy(() -> rt.jdbc().sql(RECONCILE).query().listOfRows())
            .hasStackTraceContaining("permission denied for function reconcile_shadow_privileges");
      }
    }
  }

  @Test // an operator revoke of the consume EXECUTE cannot be self-restored by the runtime
  void anOperatorRevokeOfConsumeExecuteCannotBeUndoneByTheRuntime() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient app = rt.jdbc();
      JdbcClient owner = JdbcClient.create(p.ownerConnection());

      // baseline: the runtime CAN consume
      assertThatCode(
              () ->
                  app.sql(CONSUME)
                      .params(UUID.randomUUID().toString(), UUID.randomUUID().toString())
                      .query(String.class)
                      .single())
          .doesNotThrowAnyException();

      // operator containment: revoke the consume path
      owner
          .sql(
              "REVOKE EXECUTE ON FUNCTION"
                  + " account_lifecycle.consume_account_registration(text, uuid, uuid, text)"
                  + " FROM kpss_account_lifecycle_app")
          .update();

      // the runtime tries to self-heal via the reconciler — DENIED
      assertThatThrownBy(() -> app.sql(RECONCILE).query().listOfRows())
          .hasStackTraceContaining("permission denied for function reconcile_shadow_privileges");

      // ... and the revoke is still in force
      assertThatThrownBy(
              () ->
                  app.sql(CONSUME)
                      .params(UUID.randomUUID().toString(), UUID.randomUUID().toString())
                      .query(String.class)
                      .single())
          .hasStackTraceContaining("permission denied");

      // only the schema owner can repair it
      p.reconcileShadowPrivilegesAsOwner();
      assertThatCode(
              () ->
                  app.sql(CONSUME)
                      .params(UUID.randomUUID().toString(), UUID.randomUUID().toString())
                      .query(String.class)
                      .single())
          .as("the schema owner restored the runtime's sanctioned consume path")
          .doesNotThrowAnyException();
    }
  }

  @Test // an operator revoke of the receipt SELECT cannot be self-restored by the runtime
  void anOperatorRevokeOfReceiptSelectCannotBeUndoneByTheRuntime() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient app = rt.jdbc();
      JdbcClient owner = JdbcClient.create(p.ownerConnection());

      assertThatCode(() -> app.sql("SELECT count(*) FROM account_lifecycle.account_registration_receipt").query().listOfRows())
          .doesNotThrowAnyException();

      owner
          .sql("REVOKE SELECT ON account_lifecycle.account_registration_receipt FROM kpss_account_lifecycle_app")
          .update();

      assertThatThrownBy(() -> app.sql(RECONCILE).query().listOfRows())
          .hasStackTraceContaining("permission denied for function reconcile_shadow_privileges");
      assertThatThrownBy(
              () -> app.sql("SELECT count(*) FROM account_lifecycle.account_registration_receipt").query().listOfRows())
          .hasStackTraceContaining("permission denied");

      p.reconcileShadowPrivilegesAsOwner();
      assertThatCode(
              () -> app.sql("SELECT count(*) FROM account_lifecycle.account_registration_receipt").query().listOfRows())
          .doesNotThrowAnyException();
    }
  }

  @Test // the runtime cannot ALTER ROLE / CREATE ROLE / CREATE FUNCTION / ALTER FUNCTION / DDL
  void theRuntimeRoleHasNoDdlOrRoleAdministrationPath() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient app = rt.jdbc();
      for (String forbidden :
          new String[] {
            "GRANT EXECUTE ON FUNCTION account_lifecycle.reconcile_shadow_privileges() TO kpss_account_lifecycle_app",
            "ALTER ROLE kpss_account_lifecycle_app SUPERUSER",
            "CREATE ROLE kpss_shadow_escalation LOGIN",
            "CREATE FUNCTION account_lifecycle.sneaky() RETURNS void LANGUAGE sql AS 'SELECT 1'",
            "ALTER FUNCTION account_lifecycle.reconcile_shadow_privileges() RENAME TO reconcile_pwned",
            "CREATE TABLE account_lifecycle.sneaky (id int)",
            "DROP FUNCTION account_lifecycle.reconcile_shadow_privileges()"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update())
            .as("runtime must be denied: %s", forbidden)
            .isInstanceOf(org.springframework.dao.DataAccessException.class);
      }
    }
  }

  @Test // a GRANT issued by the runtime confers nothing (it holds no grant option / ownership)
  void aGrantIssuedByTheRuntimeConfersNothing() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient app = rt.jdbc();
      JdbcClient owner = JdbcClient.create(p.ownerConnection());

      // The runtime HOLDS SELECT on the receipt but has no GRANT OPTION — PostgreSQL answers
      // with a WARNING, not an error, so assert the EFFECT: the backfill role stays empty.
      app.sql(
              "GRANT SELECT ON account_lifecycle.account_registration_receipt TO kpss_account_lifecycle_backfill")
          .update();

      assertThat(
              owner
                  .sql(
                      "SELECT has_table_privilege('kpss_account_lifecycle_backfill',"
                          + " 'account_lifecycle.account_registration_receipt', 'SELECT')")
                  .query(Boolean.class)
                  .single())
          .as("the runtime cannot widen the backfill role")
          .isFalse();
    }
  }

  @Test // the W2-C backfill role keeps ZERO W2-D authority after V007
  void theBackfillRoleHasNoW2dAuthority() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      for (String probe :
          new String[] {
            "has_function_privilege('kpss_account_lifecycle_backfill',"
                + " 'account_lifecycle.consume_account_registration(text,uuid,uuid,text)', 'EXECUTE')",
            "has_function_privilege('kpss_account_lifecycle_backfill',"
                + " 'account_lifecycle.reconcile_shadow_privileges()', 'EXECUTE')",
            "has_table_privilege('kpss_account_lifecycle_backfill',"
                + " 'account_lifecycle.account_registration_receipt', 'SELECT')",
            "has_table_privilege('kpss_account_lifecycle_backfill',"
                + " 'account_lifecycle.account_registration_receipt', 'INSERT')"
          }) {
        assertThat(owner.sql("SELECT " + probe).query(Boolean.class).single())
            .as(probe)
            .isFalse();
      }
    }
  }

  @Test // PUBLIC and a foreign role are denied the reconciler and the consume path
  void publicAndAForeignRoleAreDeniedTheReconcilerAndTheConsumePath() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      assertThat(
              JdbcClient.create(p.ownerConnection())
                  .sql("SELECT has_function_privilege('public', 'account_lifecycle.reconcile_shadow_privileges()', 'EXECUTE')")
                  .query(Boolean.class)
                  .single())
          .isFalse();

      String foreign = "acct_foreign_reconcile_" + Long.toHexString(System.nanoTime());
      PostgresSupport.execAdmin("CREATE ROLE " + foreign + " LOGIN PASSWORD 'syn_foreign_reconcile_pw'");
      try (HikariDataSource ds = p.poolAs(foreign, "syn_foreign_reconcile_pw")) {
        JdbcClient jdbc = JdbcClient.create(ds);
        assertThatThrownBy(() -> jdbc.sql(RECONCILE).query().listOfRows())
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(
                () ->
                    jdbc.sql(CONSUME)
                        .params(UUID.randomUUID().toString(), UUID.randomUUID().toString())
                        .query(String.class)
                        .single())
            .hasStackTraceContaining("permission denied");
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreign);
      }
    }
  }

  @Test // owner reconciliation restores the runtime, then the verify-only guard passes
  void ownerReconciliationRestoresTheRuntimeAndTheVerifyOnlyGuardPasses() {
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
          .isInstanceOf(dev.kpssos.platform.foundation.persistence.PlatformConfigurationException.class);

      p.reconcileShadowPrivilegesAsOwner();

      assertThatCode(() -> RegistrationShadowRuntimeGuard.verify(rt.dataSource())).doesNotThrowAnyException();
    }
  }
}
