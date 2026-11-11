package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — Wave 2 gap S5, the mechanism for the three carried Low findings:
 *
 * <ul>
 *   <li>{@code W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING} — the receipt stores a payload digest and a
 *       replay of the same {@code event_id} with a different payload is REFUSED (never a duplicate);
 *   <li>{@code W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING} — the test-only projection
 *       rejects the same version arriving with a different standing and fails closed;
 *   <li>{@code W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS} — rejections and observed volume are part of
 *       the clean-window evidence.
 * </ul>
 *
 * Mechanism evidence only: the findings' policy items (thresholds, cohort, approver) stay owner
 * decisions and real operational evidence stays external.
 */
class RegistrationReceiptPayloadBindingIT {

  private static final String DIGEST_A = "a".repeat(64);
  private static final String DIGEST_B = "b".repeat(64);

  private AccountLifecycleProvisioning account;
  private ShadowBackboneHarness harness;
  private ContextBoundDataSource runtime;
  private PostgresAccountRegistrationShadowStore store;
  private JdbcClient admin;

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    harness = new ShadowBackboneHarness();
    runtime = account.runtimeDataSource();
    store = new PostgresAccountRegistrationShadowStore(runtime.dataSource());
    admin = JdbcClient.create(account.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (harness != null) harness.close();
    if (account != null) account.close();
  }

  private String snapshot() {
    return admin.sql(
            "SELECT (SELECT count(*) FROM account_lifecycle.account_standing) || '|'"
                + " || (SELECT count(*) FROM account_lifecycle.account_standing_transition) || '|'"
                + " || (SELECT count(*) FROM account_lifecycle.account_registration_receipt)")
        .query(String.class)
        .single();
  }

  private RegistrationShadowConsumer consumer() {
    return new RegistrationShadowConsumer(
        harness.reader(),
        new RegistrationEventValidator(new ObjectMapper()),
        store,
        new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop()));
  }

  @Test
  void theReceiptRecordsTheDigest_aSameDigestReplayIsADuplicate_aDifferentDigestIsRefusedWithNoWrite() {
    UUID event = UUID.randomUUID();
    UUID user = UUID.randomUUID();
    ShadowConsumerName name = ShadowConsumerName.REGISTRATION_SHADOW;

    assertThat(store.consume(name, event, user, "w2d-registered", DIGEST_A)).isEqualTo(ShadowConsumeOutcome.BOOTSTRAP_CREATED);
    assertThat(admin.sql("SELECT payload_digest FROM account_lifecycle.account_registration_receipt WHERE event_id = ?::uuid")
            .param(event.toString()).query(String.class).single())
        .isEqualTo(DIGEST_A);
    assertThat(store.consume(name, event, user, "w2d-registered", DIGEST_A)).isEqualTo(ShadowConsumeOutcome.DUPLICATE);

    String before = snapshot();
    assertThatThrownBy(() -> store.consume(name, event, user, "w2d-registered", DIGEST_B))
        .isInstanceOf(RegistrationReceiptConflictException.class);
    assertThatThrownBy(() -> store.consume(name, event, UUID.randomUUID(), "w2d-registered", DIGEST_A))
        .isInstanceOf(RegistrationReceiptConflictException.class);
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void theV006CallShapeNoLongerMasksADifferentUserBehindAReceiptedEventId() {
    UUID event = UUID.randomUUID();
    UUID user = UUID.randomUUID();
    ShadowConsumerName name = ShadowConsumerName.REGISTRATION_SHADOW;
    assertThat(store.consume(name, event, user, "w2d-registered")).isEqualTo(ShadowConsumeOutcome.BOOTSTRAP_CREATED);
    assertThat(store.consume(name, event, user, "w2d-registered")).isEqualTo(ShadowConsumeOutcome.DUPLICATE);
    String before = snapshot();
    assertThatThrownBy(() -> store.consume(name, event, UUID.randomUUID(), "w2d-registered"))
        .isInstanceOf(RegistrationReceiptConflictException.class);
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void theDigestBoundPathRequiresAWellFormedDigest() {
    ShadowConsumerName name = ShadowConsumerName.REGISTRATION_SHADOW;
    assertThatThrownBy(() -> store.consume(name, UUID.randomUUID(), UUID.randomUUID(), "x", "not-a-digest"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () -> runtime.jdbc()
                .sql("SELECT account_lifecycle.consume_account_registration('account-registration-shadow', gen_random_uuid(), gen_random_uuid(), 'x', NULL)")
                .query(String.class).single())
        .hasStackTraceContaining("payload digest is required");
  }

  @Test
  void revokingTheV006ConsumeOverloadStillContainsTheDigestBoundPath() {
    JdbcClient owner = JdbcClient.create(account.ownerConnection());
    owner.sql("REVOKE EXECUTE ON FUNCTION account_lifecycle.consume_account_registration(text, uuid, uuid, text) FROM kpss_account_lifecycle_app")
        .update();
    String before = snapshot();
    assertThatThrownBy(() -> store.consume(ShadowConsumerName.REGISTRATION_SHADOW, UUID.randomUUID(), UUID.randomUUID(), "x", DIGEST_A))
        .hasStackTraceContaining("permission denied");
    assertThat(snapshot()).isEqualTo(before);
    account.reconcileShadowPrivilegesAsOwner();
    assertThat(store.consume(ShadowConsumerName.REGISTRATION_SHADOW, UUID.randomUUID(), UUID.randomUUID(), "x", DIGEST_A))
        .isEqualTo(ShadowConsumeOutcome.BOOTSTRAP_CREATED);
  }

  @Test
  void theDigestIsFieldOrderIndependentButContentSensitive() {
    String a = "{\"b\":1,\"a\":{\"y\":2,\"x\":3}}";
    String reordered = "{\"a\":{\"x\":3,\"y\":2},\"b\":1}";
    String changed = "{\"a\":{\"x\":3,\"y\":2},\"b\":2}";
    assertThat(RegistrationPayloadDigest.of(a)).isEqualTo(RegistrationPayloadDigest.of(reordered)).matches("^[0-9a-f]{64}$");
    assertThat(RegistrationPayloadDigest.of(changed)).isNotEqualTo(RegistrationPayloadDigest.of(a));
  }

  @Test
  void aConflictingReplayOnTheBackboneIsCountedAsARejection_andTheWindowIsNotClean() {
    UUID user = UUID.randomUUID();
    UUID event = UUID.randomUUID();
    harness.publish(RegistrationEventFixtures.registered(event, user));
    RegistrationShadowConsumer consumer = consumer();
    RegistrationShadowConsumer.DrainSummary first = consumer.drainToQuiescence(10, 5);
    assertThat(first.consumed()).isEqualTo(1);
    assertThat(first.isCleanWindow(1)).isTrue();

    // the same event id re-appears with DIFFERENT content (e.g. a rebuilt transport replaying a
    // corrupted copy): replace the backbone row and re-scan from the start
    JdbcClient backboneAdmin = JdbcClient.create(harness.backboneAdminDataSource());
    backboneAdmin.sql("DELETE FROM platform_event_backbone WHERE event_id = ?::uuid").param(event.toString()).update();
    harness.injectRawBackboneMessage(
        event.toString(), "account.registered", RegistrationEventFixtures.rawJson(user, Map.of("eventId", event.toString(), "correlationId", "replayed_lineage")));
    String before = snapshot();
    consumer.resetCursor();

    RegistrationShadowConsumer.DrainSummary replay = consumer.drainToQuiescence(10, 5);

    assertThat(replay.rejected()).isEqualTo(1);
    assertThat(replay.rejectionsByReason()).containsEntry(RegistrationEventRejection.Reason.CONFLICTING_REPLAY, 1);
    assertThat(replay.backlogRemaining()).isZero();
    assertThat(replay.isCleanWindow(1)).as("a drained backlog with a rejection is NOT clean").isFalse();
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void aWindowThatOnlyDrainedRejectionsOrSawTooLittleTrafficIsNotClean() {
    harness.injectRawBackboneMessage("account.registered", RegistrationEventFixtures.rawJson(UUID.randomUUID(), Map.of("type", "account.status.changed")));
    harness.injectRawBackboneMessage("account.registered", RegistrationEventFixtures.rawJson(UUID.randomUUID(), Map.of("version", "2.0.0")));
    RegistrationShadowConsumer.DrainSummary allRejected = consumer().drainToQuiescence(10, 5);
    assertThat(allRejected.backlogRemaining()).isZero();
    assertThat(allRejected.examined()).isEqualTo(2);
    assertThat(allRejected.rejected()).isEqualTo(2);
    assertThat(allRejected.isCleanWindow(1)).isFalse();

    harness.close();
    harness = new ShadowBackboneHarness(); // a fresh, silent transport — closed by tearDown
    RegistrationShadowConsumer.DrainSummary empty = consumer().drainToQuiescence(10, 2);
    assertThat(empty.examined()).isZero();
    assertThat(empty.isCleanWindow(1)).as("zero observed volume is never clean").isFalse();
    assertThatThrownBy(() -> empty.isCleanWindow(0)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void theCanaryProjectionRejectsTheSameVersionWithADifferentStanding_andFailsClosed() {
    CanaryStandingProjection canary =
        new CanaryStandingProjection(
            JdbcClient.create(harness.backboneReaderDataSource()),
            new ObjectMapper(),
            new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop()));
    UUID user = UUID.randomUUID();
    harness.publish(RegistrationEventFixtures.statusChanged(user, 1, "active", "reactivated"));
    canary.drain();
    assertThat(canary.checkAccess(user)).isEqualTo(CanaryStandingProjection.AccessDecision.ALLOW);

    harness.publish(RegistrationEventFixtures.statusChanged(user, 1, "suspended", "suspended"));
    canary.drain();
    assertThat(canary.isConflicted(user)).isTrue();
    assertThat(canary.projectedStanding(user)).as("the first-seen value is kept, never overwritten").isEqualTo("active");
    assertThat(canary.checkAccess(user)).as("a conflicted account fails closed").isEqualTo(CanaryStandingProjection.AccessDecision.DENY);

    harness.publish(RegistrationEventFixtures.statusChanged(user, 2, "active", "reactivated"));
    canary.drain();
    assertThat(canary.checkAccess(user)).as("a later version cannot launder the conflict").isEqualTo(CanaryStandingProjection.AccessDecision.DENY);

    UUID other = UUID.randomUUID();
    harness.publish(RegistrationEventFixtures.statusChanged(other, 1, "active", "reactivated"));
    harness.publish(RegistrationEventFixtures.statusChanged(other, 1, "active", "reactivated"));
    canary.drain();
    assertThat(canary.isConflicted(other)).as("an identical redelivery is a plain duplicate").isFalse();
    assertThat(canary.checkAccess(other)).isEqualTo(CanaryStandingProjection.AccessDecision.ALLOW);
  }
}
