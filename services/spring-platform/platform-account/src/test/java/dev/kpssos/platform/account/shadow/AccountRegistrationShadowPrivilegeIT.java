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
 * Real PostgreSQL 17 — the W2-D DB role / privilege model (§M39). The accepted normal runtime
 * role is the event-consumer identity and holds ONLY EXECUTE on
 * {@code consume_account_registration} + SELECT on the receipt. The W2-C backfill role is NOT
 * a consumer. A foreign / PUBLIC role can touch neither. The narrow backbone read role can
 * only SELECT the transport table.
 */
class AccountRegistrationShadowPrivilegeIT {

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

  private ContextBoundDataSource backfill(AccountLifecycleProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "account-lifecycle-backfill",
            p.adminUrl,
            AccountLifecycleProvisioning.SCHEMA,
            AccountLifecycleProvisioning.BACKFILL_ROLE,
            AccountLifecycleProvisioning.BACKFILL_PW,
            2));
  }

  @Test // 22 — normal runtime has exactly the canonical W2-D capability, nothing more
  void theRuntimeRoleCanOnlyExecuteTheSanctionedConsumePathAndReadTheReceipt() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient app = rt.jdbc();
      String user = UUID.randomUUID().toString();
      String eventId = UUID.randomUUID().toString();

      // ALLOWED
      assertThatCode(
              () ->
                  app.sql("SELECT account_lifecycle.consume_account_registration('account-registration-shadow', ?::uuid, ?::uuid, 'w2d-registered')")
                      .params(eventId, user)
                      .query(String.class)
                      .single())
          .doesNotThrowAnyException();
      assertThatCode(
              () ->
                  app.sql("SELECT count(*) FROM account_lifecycle.account_registration_receipt").query().listOfRows())
          .doesNotThrowAnyException();

      // DENIED — every raw receipt DML path
      for (String forbidden :
          new String[] {
            "INSERT INTO account_lifecycle.account_registration_receipt (consumer_name, event_id, user_id, outcome)"
                + " VALUES ('x', gen_random_uuid(), gen_random_uuid(), 'bootstrap_created')",
            "UPDATE account_lifecycle.account_registration_receipt SET outcome = 'bootstrap_existing'",
            "DELETE FROM account_lifecycle.account_registration_receipt",
            "TRUNCATE account_lifecycle.account_registration_receipt"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update())
            .as("runtime role must be denied: %s", forbidden)
            .hasStackTraceContaining("permission denied");
      }

      // W2-D remediation (W2_D_RECONCILER_RUNTIME_SELF_REGRANT): the runtime role holds NO
      // EXECUTE on the SECURITY DEFINER reconciler, so an operator-revoked privilege can never
      // be restored by the runtime itself (M39 revocable least privilege).
      assertThatThrownBy(
              () -> app.sql("SELECT account_lifecycle.reconcile_shadow_privileges()").query().listOfRows())
          .hasStackTraceContaining("permission denied for function reconcile_shadow_privileges");

      // still fenced out of the W2-C checkpoint objects (unchanged) and raw standing DML
      assertThatThrownBy(
              () ->
                  app.sql("SELECT * FROM account_lifecycle.account_initialization_checkpoint").query().listOfRows())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () ->
                  app.sql(
                          "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), 'active')")
                      .update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test // 23 — the backfill role is NOT the event consumer
  void theBackfillRoleCannotConsumeRegistrationEventsOrTouchTheReceipt() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource bf = backfill(p)) {
      JdbcClient app = bf.jdbc();
      assertThatThrownBy(
              () ->
                  app.sql(
                          "SELECT account_lifecycle.consume_account_registration('account-registration-shadow', gen_random_uuid(), gen_random_uuid(), 'x')")
                      .query(String.class)
                      .single())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () -> app.sql("SELECT * FROM account_lifecycle.account_registration_receipt").query().listOfRows())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () ->
                  app.sql("SELECT account_lifecycle.reconcile_shadow_privileges()").query().listOfRows())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test // 24 — foreign / PUBLIC roles are denied
  void aForeignRoleAndPublicAreDeniedTheConsumePathAndTheReceipt() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String foreign = "acct_foreign_shadow_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_shadow_pw";
      PostgresSupport.execAdmin("CREATE ROLE " + foreign + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource ds = p.poolAs(foreign, pw)) {
        JdbcClient jdbc = JdbcClient.create(ds);
        assertThatThrownBy(
                () ->
                    jdbc.sql(
                            "SELECT account_lifecycle.consume_account_registration('account-registration-shadow', gen_random_uuid(), gen_random_uuid(), 'x')")
                        .query(String.class)
                        .single())
            .hasStackTraceContaining("permission denied");
        assertThatThrownBy(
                () -> jdbc.sql("SELECT * FROM account_lifecycle.account_registration_receipt").query().listOfRows())
            .hasStackTraceContaining("permission denied");
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreign);
      }
    }
  }

  @Test // the receipt is append-only even for the schema owner
  void theReceiptTableRejectsUpdateAndDeleteEvenForThePrivilegedOwner() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      rt.jdbc()
          .sql("SELECT account_lifecycle.consume_account_registration('account-registration-shadow', ?::uuid, ?::uuid, 'w2d-registered')")
          .params(UUID.randomUUID().toString(), UUID.randomUUID().toString())
          .query(String.class)
          .single();

      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      assertThatThrownBy(
              () ->
                  owner.sql("UPDATE account_lifecycle.account_registration_receipt SET outcome = 'bootstrap_existing'").update())
          .hasStackTraceContaining("append-only");
      assertThatThrownBy(
              () -> owner.sql("DELETE FROM account_lifecycle.account_registration_receipt").update())
          .hasStackTraceContaining("append-only");
    }
  }

  @Test // the narrow backbone reader role can only SELECT the transport table
  void theBackboneReaderRoleIsReadOnlyOnTheTransportTable() {
    try (ShadowBackboneHarness harness = new ShadowBackboneHarness()) {
      JdbcClient reader = JdbcClient.create(harness.backboneReaderDataSource());
      assertThatCode(() -> reader.sql("SELECT count(*) FROM platform_event_backbone").query().listOfRows())
          .doesNotThrowAnyException();
      assertThatThrownBy(
              () ->
                  reader
                      .sql(
                          "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                              + " VALUES (gen_random_uuid(), 'x', '{}', '{}'::jsonb)")
                      .update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> reader.sql("DELETE FROM platform_event_backbone").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(() -> reader.sql("CREATE TABLE sneaky (id int)").update())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test // a DB with no runtime / backfill role still migrates cleanly — V006 grants are safe no-ops
  void v006GrantsAreSafeNoOpsWhenTheRolesAreAbsent() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(
              jdbc.sql(
                      "SELECT count(*)::int FROM information_schema.tables"
                          + " WHERE table_schema = 'account_lifecycle' AND table_name = 'account_registration_receipt'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM flyway_schema_history WHERE version = '006' AND success")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }
}
