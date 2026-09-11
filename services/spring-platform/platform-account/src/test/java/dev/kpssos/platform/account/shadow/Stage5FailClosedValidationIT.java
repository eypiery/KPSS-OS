package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — W2-E / Stage 5 LOCAL VALIDATION: the FAIL-CLOSED matrix
 * (MIGRATION_ROADMAP.md §M12.4 Stage 5; §M34 "Authorization tests pass: resource-owner authz;
 * deny-by-default; fail-closed on high-risk paths"). Malformed identity / mismatched aggregate
 * / invalid envelope are already exhaustively proven at the unit level
 * ({@code RegistrationEventValidatorTest}) and through the real backbone
 * ({@code RegistrationShadowConsumerIT}'s contract-attack matrix) — this file adds a single
 * consolidated real-backbone proof for Stage-5 audit readability plus the scenarios NOT
 * already covered: a privilege revoked MID-BATCH (between two otherwise-successful drains,
 * combining the accepted incident-containment and crash-retry invariants in one flow) and a
 * foreign role's full end-to-end attempt. "Account DB unavailable" and "backbone unavailable"
 * are already proven in {@code AccountRegistrationShadowCrashRetryIT} (tests 17 and the
 * backbone-reader-outage case) and are not duplicated here. Zero production-code changes.
 */
class Stage5FailClosedValidationIT {

  private AccountLifecycleProvisioning account;
  private ShadowBackboneHarness harness;
  private RegistrationShadowConsumer consumer;
  private PostgresAccountRegistrationShadowStore store;
  private JdbcClient admin;

  private static final AccountRegistrationShadowTelemetry TELEMETRY =
      new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    harness = new ShadowBackboneHarness();
    store = new PostgresAccountRegistrationShadowStore(account.runtimeDataSource().dataSource());
    consumer =
        new RegistrationShadowConsumer(harness.reader(), new RegistrationEventValidator(new ObjectMapper()), store, TELEMETRY);
    admin = JdbcClient.create(account.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (harness != null) {
      harness.close();
    }
    if (account != null) {
      account.close();
    }
  }

  private long standingRows() {
    return admin.sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing").query(Long.class).single();
  }

  private Optional<String> standingOf(UUID user) {
    return admin
        .sql("SELECT standing FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(String.class)
        .optional();
  }

  private long receipts() {
    return store.receiptCount(ShadowConsumerName.REGISTRATION_SHADOW);
  }

  private RegistrationShadowResult inject(UUID user, Map<String, Object> overrides) {
    harness.injectRawBackboneMessage("account.registered", RegistrationEventFixtures.rawJson(user, overrides));
    return consumer.drainOnce(10);
  }

  // ---- 1. consolidated malformed identity / mismatched aggregate / invalid envelope ----

  @Test
  void aMalformedIdentityIsRejectedBeforeAnyMutation() {
    UUID user = RegistrationEventFixtures.deterministicUser(600);
    RegistrationShadowResult result = inject(user, Map.of("aggregateId", "not-a-canonical-uuid"));
    assertThat(result.rejected()).isGreaterThanOrEqualTo(1);
    assertThat(standingRows()).isZero();
    assertThat(receipts()).isZero();
  }

  @Test
  void aMismatchedAggregateIdentityIsRejectedBeforeAnyMutation() {
    UUID aggregateUser = RegistrationEventFixtures.deterministicUser(601);
    UUID payloadUser = RegistrationEventFixtures.deterministicUser(602);
    RegistrationShadowResult result =
        inject(aggregateUser, Map.of("payload", Map.of("userId", payloadUser.toString())));
    assertThat(result.rejectionsByReason()).containsKey(RegistrationEventRejection.Reason.PAYLOAD_MISMATCH);
    assertThat(standingOf(aggregateUser)).isEmpty();
    assertThat(standingOf(payloadUser)).isEmpty();
    assertThat(receipts()).isZero();
  }

  @Test
  void anInvalidEnvelopeIsRejectedBeforeAnyMutation() {
    // the transport column is JSONB, so a non-object envelope (syntactically valid JSON, but
    // not the required object shape) is the malformed case reachable through a real insert.
    harness.injectRawBackboneMessage("account.registered", "[1,2,3]");
    RegistrationShadowResult result = consumer.drainOnce(10);
    assertThat(result.rejectionsByReason()).containsKey(RegistrationEventRejection.Reason.MALFORMED_ENVELOPE);
    assertThat(standingRows()).isZero();
    assertThat(receipts()).isZero();
  }

  // ---- 2. a foreign role's full end-to-end attempt is denied everywhere -------------

  @Test
  void aForeignRoleCanNeitherConsumeNorReadTheReceiptNorReadTheBackbone() {
    String foreign = "acct_foreign_failclosed_" + Long.toHexString(System.nanoTime());
    dev.kpssos.platform.foundation.testsupport.PostgresSupport.execAdmin(
        "CREATE ROLE " + foreign + " LOGIN PASSWORD 'syn_foreign_failclosed_pw'");
    try (com.zaxxer.hikari.HikariDataSource foreignAccountDs = account.poolAs(foreign, "syn_foreign_failclosed_pw")) {
      JdbcClient foreignAccount = JdbcClient.create(foreignAccountDs);
      assertThatThrownBy(
              () ->
                  foreignAccount
                      .sql(
                          "SELECT account_lifecycle.consume_account_registration('account-registration-shadow',"
                              + " gen_random_uuid(), gen_random_uuid(), 'x')")
                      .query(String.class)
                      .single())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () ->
                  foreignAccount.sql("SELECT * FROM account_lifecycle.account_registration_receipt").query().listOfRows())
          .hasStackTraceContaining("permission denied");
    } finally {
      dev.kpssos.platform.foundation.testsupport.PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreign);
    }

    // the narrow backbone reader role is equally fenced from writing the transport table —
    // re-verified here as part of the SAME end-to-end foreign-role denial proof.
    JdbcClient reader = JdbcClient.create(harness.backboneReaderDataSource());
    assertThatThrownBy(
            () ->
                reader
                    .sql(
                        "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                            + " VALUES (gen_random_uuid(), 'x', '{}', '{}'::jsonb)")
                    .update())
        .hasStackTraceContaining("permission denied");
  }

  // ---- 3. a privilege revoked MID-BATCH halts cleanly without corrupting prior effects ----

  @Test
  void aPrivilegeRevokedBetweenTwoDrainsHaltsTheSecondWithoutTouchingTheFirstsEffect() {
    UUID userBeforeRevoke = RegistrationEventFixtures.deterministicUser(620);
    UUID userAfterRevoke = RegistrationEventFixtures.deterministicUser(621);

    harness.publish(RegistrationEventFixtures.registered(userBeforeRevoke));
    RegistrationShadowResult first = consumer.drainOnce(10);
    assertThat(first.bootstrapCreated()).isEqualTo(1);
    assertThat(standingOf(userBeforeRevoke)).contains("active");
    assertThat(receipts()).isEqualTo(1);

    // operator incident-containment: revoke the runtime's sanctioned consume path mid-stream.
    JdbcClient owner = JdbcClient.create(account.ownerConnection());
    owner
        .sql(
            "REVOKE EXECUTE ON FUNCTION"
                + " account_lifecycle.consume_account_registration(text, uuid, uuid, text)"
                + " FROM kpss_account_lifecycle_app")
        .update();

    harness.publish(RegistrationEventFixtures.registered(userAfterRevoke));
    RegistrationShadowResult second = consumer.drainOnce(10);

    assertThat(second.haltedOnFailure()).as("the batch halts rather than silently skipping").isTrue();
    assertThat(second.failed()).isEqualTo(1);
    assertThat(standingOf(userAfterRevoke)).as("no unauthorized mutation for the revoked-privilege event").isEmpty();
    // the FIRST user's already-committed effect must be completely untouched by the failure.
    assertThat(standingOf(userBeforeRevoke)).contains("active");
    assertThat(standingRows()).isEqualTo(1);
    assertThat(receipts()).as("no receipt for the failed event; the first receipt is unaffected").isEqualTo(1);

    // the runtime cannot self-restore (accepted W2_D_RECONCILER_RUNTIME_SELF_REGRANT fix) —
    // only the owner can repair, and the halted event is then safely retryable.
    account.reconcileShadowPrivilegesAsOwner();
    RegistrationShadowConsumer.DrainSummary retried = consumer.drainToQuiescence(10, 5);
    assertThat(retried.haltedOnFailure()).isFalse();
    assertThat(standingOf(userAfterRevoke)).contains("active");
    assertThat(standingRows()).isEqualTo(2);
    assertThat(receipts()).isEqualTo(2);
  }

  // ---- 4. the runtime guard fails closed on a genuinely invalid local configuration ----

  @Test
  void theRuntimeGuardFailsClosedWhenTheRuntimeCapabilityIsMissing() {
    JdbcClient owner = JdbcClient.create(account.ownerConnection());
    owner
        .sql("REVOKE SELECT ON account_lifecycle.account_registration_receipt FROM kpss_account_lifecycle_app")
        .update();
    ContextBoundDataSource runtime = account.runtimeDataSource();

    assertThatThrownBy(() -> RegistrationShadowRuntimeGuard.verify(runtime.dataSource()))
        .isInstanceOf(dev.kpssos.platform.foundation.persistence.PlatformConfigurationException.class);

    account.reconcileShadowPrivilegesAsOwner();
    assertThatCode(() -> RegistrationShadowRuntimeGuard.verify(runtime.dataSource())).doesNotThrowAnyException();
  }
}
