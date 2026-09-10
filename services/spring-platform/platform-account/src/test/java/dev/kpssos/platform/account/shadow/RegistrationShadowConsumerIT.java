package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Account Lifecycle registration SHADOW consumer end to end through
 * the ACTUAL Wave-1 local event path: fixture -> {@code OutboxStore.append} -> the REAL
 * {@code OutboxRelay} -> the REAL {@code PostgresEventBackbone} -> {@link RegistrationShadowConsumer}
 * -> {@code account_lifecycle} DB. NO direct {@code handler.handle(fakeEvent)}. NO Supabase.
 */
class RegistrationShadowConsumerIT {

  private AccountLifecycleProvisioning account;
  private ShadowBackboneHarness harness;
  private ContextBoundDataSource runtimeDs;
  private RegistrationShadowConsumer consumer;
  private PostgresAccountRegistrationShadowStore store;
  private JdbcClient admin;

  private static final AccountRegistrationShadowTelemetry TELEMETRY =
      new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    harness = new ShadowBackboneHarness();
    runtimeDs = account.runtimeDataSource();
    store = new PostgresAccountRegistrationShadowStore(runtimeDs.dataSource());
    consumer =
        new RegistrationShadowConsumer(
            harness.reader(), new RegistrationEventValidator(new ObjectMapper()), store, TELEMETRY);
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

  // ---- helpers ------------------------------------------------------------

  private long standingRows() {
    return admin.sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing").query(Long.class).single();
  }

  private long transitionRows() {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition")
        .query(Long.class)
        .single();
  }

  private long transitionsFor(UUID user) {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(Long.class)
        .single();
  }

  private Optional<String> standingOf(UUID user) {
    return admin
        .sql("SELECT standing FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(String.class)
        .optional();
  }

  private long statusVersionOf(UUID user) {
    return admin
        .sql("SELECT status_version FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(Long.class)
        .single();
  }

  private long receipts() {
    return store.receiptCount(ShadowConsumerName.REGISTRATION_SHADOW);
  }

  private void seedStanding(UUID user, String standing, long version) {
    admin
        .sql(
            "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version)"
                + " VALUES (?::uuid, ?, ?)")
        .params(user.toString(), standing, version)
        .update();
  }

  private void assertNoAccountEffect() {
    assertThat(standingRows()).as("no standing row").isZero();
    assertThat(transitionRows()).as("no audit row").isZero();
    assertThat(receipts()).as("no consumer receipt").isZero();
  }

  // ---- matrix ------------------------------------------------------------

  @Test // 1 + 2
  void aValidRegistrationThroughTheRealBackboneCreatesActiveAtZeroWithOneAuditFact() {
    UUID user = RegistrationEventFixtures.deterministicUser(1);
    assertThat(harness.publish(RegistrationEventFixtures.registered(user)).published()).isEqualTo(1);
    assertThat(harness.backboneCount()).isEqualTo(1);

    RegistrationShadowResult result = consumer.drainOnce(10);

    assertThat(result.consumed()).isEqualTo(1);
    assertThat(result.bootstrapCreated()).isEqualTo(1);
    assertThat(standingOf(user)).contains("active");
    assertThat(statusVersionOf(user)).isZero();
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(
            admin
                .sql(
                    "SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition"
                        + " WHERE user_id = ?::uuid AND previous_standing IS NULL AND new_standing = 'active'"
                        + "   AND status_version = 0")
                .param(user.toString())
                .query(Long.class)
                .single())
        .as("exactly one initial bootstrap transition: null -> active @ 0")
        .isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 3
  void sameEventIdReplayCreatesNoDuplicateStandingOrAudit() {
    UUID eventId = UUID.randomUUID();
    UUID user = RegistrationEventFixtures.deterministicUser(2);
    dev.kpssos.platform.foundation.outbox.OutboxEnvelope envelope =
        RegistrationEventFixtures.registered(eventId, user);
    harness.publish(envelope);
    // a redelivery of the SAME event_id to the backbone is deduped there (at-least-once)
    assertThat(harness.backbone().publish(envelope))
        .isEqualTo(dev.kpssos.platform.foundation.outbox.EventBackbone.PublishOutcome.ALREADY_PRESENT);
    assertThat(harness.backboneCount()).isEqualTo(1);

    consumer.drainOnce(10); // consumes it once
    consumer.resetCursor(); // the consumer is redelivered the same event_id (restart)
    RegistrationShadowResult second = consumer.drainOnce(10);

    assertThat(second.duplicates()).isEqualTo(1);
    assertThat(standingRows()).isEqualTo(1);
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 5
  void differentEventIdsForTheSameUserYieldOneStandingAndOneAudit() {
    UUID user = RegistrationEventFixtures.deterministicUser(3);
    harness.publish(RegistrationEventFixtures.registered(UUID.randomUUID(), user));
    harness.publish(RegistrationEventFixtures.registered(UUID.randomUUID(), user));
    assertThat(harness.backboneCount()).isEqualTo(2);

    consumer.drainToQuiescence(10, 5);

    assertThat(standingRows()).isEqualTo(1);
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(receipts()).as("two DIFFERENT transport receipts, one business effect").isEqualTo(2);
  }

  @Test // 7
  void anExistingActiveStandingIsANoOp() {
    UUID user = RegistrationEventFixtures.deterministicUser(4);
    seedStanding(user, "active", 0);
    harness.publish(RegistrationEventFixtures.registered(user));

    RegistrationShadowResult result = consumer.drainOnce(10);

    assertThat(result.bootstrapExisting()).isEqualTo(1);
    assertThat(standingOf(user)).contains("active");
    assertThat(transitionsFor(user)).isZero(); // seeded raw, no bootstrap transition, no new one
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 8
  void anExistingSuspendedStandingIsPreserved() {
    UUID user = RegistrationEventFixtures.deterministicUser(5);
    seedStanding(user, "suspended", 2);
    harness.publish(RegistrationEventFixtures.registered(user));
    consumer.drainOnce(10);

    assertThat(standingOf(user)).contains("suspended");
    assertThat(statusVersionOf(user)).isEqualTo(2);
    assertThat(transitionsFor(user)).isZero();
  }

  @Test // 9
  void anExistingPendingDeletionStandingIsPreserved() {
    UUID user = RegistrationEventFixtures.deterministicUser(6);
    seedStanding(user, "pending_deletion", 3);
    harness.publish(RegistrationEventFixtures.registered(user));
    consumer.drainOnce(10);

    assertThat(standingOf(user)).contains("pending_deletion");
    assertThat(transitionsFor(user)).isZero();
  }

  @Test // 10
  void anExistingTerminatedStandingIsPreserved() {
    UUID user = RegistrationEventFixtures.deterministicUser(7);
    seedStanding(user, "terminated", 9);
    harness.publish(RegistrationEventFixtures.registered(user));
    consumer.drainOnce(10);

    assertThat(standingOf(user)).contains("terminated");
    assertThat(transitionsFor(user)).isZero();
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 11
  void aMalformedEnvelopeCausesNoMutation() {
    // the transport column is JSONB, so a non-object envelope is the malformed shape here
    harness.injectRawBackboneMessage("account.registered", "[1,2,3]");
    harness.injectRawBackboneMessage("account.registered", "\"just a string\"");
    RegistrationShadowResult result = consumer.drainOnce(10);

    assertThat(result.rejected()).isEqualTo(2);
    assertThat(result.rejectionsByReason()).containsEntry(RegistrationEventRejection.Reason.MALFORMED_ENVELOPE, 2);
    assertNoAccountEffect();
  }

  @Test // 12
  void anUnsupportedEventTypeIsNeverConsumedIntoStanding() {
    UUID user = RegistrationEventFixtures.deterministicUser(8);
    // a REAL account.status.changed on the backbone — the SQL type filter never polls it
    harness.publish(RegistrationEventFixtures.statusChanged(user, 0, "suspended", "suspended"));
    RegistrationShadowResult filtered = consumer.drainOnce(10);
    assertThat(filtered.examined()).isZero();

    // defence in depth: a message whose transport column says account.registered but whose
    // JSON type says otherwise is rejected by the validator
    harness.injectRawBackboneMessage(
        "account.registered", RegistrationEventFixtures.rawJson(user, java.util.Map.of("type", "account.status.changed")));
    RegistrationShadowResult spoofed = consumer.drainOnce(10);
    assertThat(spoofed.rejectionsByReason()).containsKey(RegistrationEventRejection.Reason.WRONG_TYPE);

    assertNoAccountEffect();
  }

  @Test // 13
  void anUnsupportedContractVersionCausesNoMutation() {
    UUID user = RegistrationEventFixtures.deterministicUser(9);
    harness.publish(RegistrationEventFixtures.registeredWith(user, java.util.Map.of("contractVersion", "2.0.0")));
    RegistrationShadowResult result = consumer.drainOnce(10);

    assertThat(result.rejectionsByReason()).containsKey(RegistrationEventRejection.Reason.WRONG_VERSION);
    assertNoAccountEffect();
  }

  @Test // 14
  void anInvalidUserUuidCausesNoMutation() {
    UUID user = RegistrationEventFixtures.deterministicUser(10);
    harness.publish(
        RegistrationEventFixtures.registeredWith(user, java.util.Map.of("payload", java.util.Map.of("userId", "not-a-uuid"))));
    RegistrationShadowResult result = consumer.drainOnce(10);

    assertThat(result.rejectionsByReason()).containsKey(RegistrationEventRejection.Reason.INVALID_USER_UUID);
    assertNoAccountEffect();
  }

  @Test // 15
  void aMissingEventIdCausesNoMutation() {
    UUID user = RegistrationEventFixtures.deterministicUser(11);
    harness.injectRawBackboneMessage(
        "account.registered",
        RegistrationEventFixtures.rawJson(user, java.util.Map.of("eventId", RegistrationEventFixtures.REMOVE)));
    RegistrationShadowResult result = consumer.drainOnce(10);

    assertThat(result.rejectionsByReason()).containsKey(RegistrationEventRejection.Reason.MISSING_EVENT_ID);
    assertNoAccountEffect();
  }

  @Test // 15b — a missing payload.userId
  void aMissingUserIdCausesNoMutation() {
    UUID user = RegistrationEventFixtures.deterministicUser(12);
    harness.publish(RegistrationEventFixtures.registeredWith(user, java.util.Map.of("payload", java.util.Map.of())));
    RegistrationShadowResult result = consumer.drainOnce(10);

    assertThat(result.rejectionsByReason()).containsKey(RegistrationEventRejection.Reason.MISSING_USER_ID);
    assertNoAccountEffect();
  }

  @Test // 25 + 26 — no account.status.changed feedback loop
  void theConsumerNeitherConsumesNorProducesAccountStatusChanged() {
    UUID user = RegistrationEventFixtures.deterministicUser(13);
    harness.publish(RegistrationEventFixtures.registered(user));
    harness.publish(RegistrationEventFixtures.statusChanged(user, 1, "terminated", "terminated"));

    consumer.drainToQuiescence(10, 5);

    // the registration was consumed; the status.changed was ignored; no new backbone event
    assertThat(standingOf(user)).contains("active");
    assertThat(harness.backboneCount()).as("the shadow consumer produced no event").isEqualTo(2);
    long statusChangedOnBackbone =
        JdbcClient.create(harness.backboneAdminDataSource())
            .sql("SELECT count(*)::bigint FROM platform_event_backbone WHERE event_type = 'account.status.changed'")
            .query(Long.class)
            .single();
    assertThat(statusChangedOnBackbone).isEqualTo(1);
  }

  @Test // 19 + 20 — commit succeeds, then the process dies before the cursor advances
  void aPostCommitRedeliveryIsASafeNoOp() {
    UUID user = RegistrationEventFixtures.deterministicUser(14);
    harness.publish(RegistrationEventFixtures.registered(user));

    consumer.drainOnce(10); // commits the receipt + business effect
    consumer.resetCursor(); // the in-memory cursor is lost on a crash
    RegistrationShadowResult redelivered = consumer.drainOnce(10);

    assertThat(redelivered.duplicates()).isEqualTo(1);
    assertThat(standingRows()).isEqualTo(1);
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 21 — receipt uniqueness / durable restart
  void everyReceiptIsUniqueAndSurvivesARestart() {
    List<UUID> users =
        List.of(
            RegistrationEventFixtures.deterministicUser(20),
            RegistrationEventFixtures.deterministicUser(21),
            RegistrationEventFixtures.deterministicUser(22));
    users.forEach(u -> harness.publish(RegistrationEventFixtures.registered(u)));

    consumer.drainToQuiescence(10, 5);
    consumer.resetCursor();
    RegistrationShadowConsumer.DrainSummary rerun = consumer.drainToQuiescence(10, 5);

    assertThat(rerun.consumed()).isEqualTo(3);
    assertThat(rerun.duplicates()).isEqualTo(3);
    assertThat(standingRows()).isEqualTo(3);
    assertThat(transitionRows()).isEqualTo(3);
    assertThat(receipts()).isEqualTo(3);
  }

  @Test // 33 + 34 — LOCAL CLEAN-WINDOW EVIDENCE
  void aBoundedSyntheticWindowDrainsWithZeroUnexplainedDiscrepancy() {
    UUID newA = RegistrationEventFixtures.deterministicUser(30);
    UUID newB = RegistrationEventFixtures.deterministicUser(31);
    UUID suspended = RegistrationEventFixtures.deterministicUser(32);
    seedStanding(suspended, "suspended", 4);

    // a bounded window: two new users (one delivered twice = redelivery), one existing-suspended
    harness.publish(RegistrationEventFixtures.registered(newA));
    harness.publish(RegistrationEventFixtures.registered(UUID.randomUUID(), newA)); // a second event for the same user
    harness.publish(RegistrationEventFixtures.registered(newB));
    harness.publish(RegistrationEventFixtures.registered(suspended));

    RegistrationShadowConsumer.DrainSummary window = consumer.drainToQuiescence(5, 10);

    assertThat(window.haltedOnFailure()).isFalse();
    assertThat(window.backlogRemaining()).as("the local queue drained to zero").isZero();
    assertThat(consumer.backlog()).isZero();
    assertThat(window.consumed()).isEqualTo(4);
    // zero duplicate business effects: newA + newB became active@0 once each; suspended preserved
    assertThat(standingRows()).isEqualTo(3);
    assertThat(transitionRows()).as("exactly one initial audit fact per newly-bootstrapped account").isEqualTo(2);
    assertThat(standingOf(suspended)).contains("suspended");
    assertThat(receipts()).isEqualTo(4);

    // a second drain finds nothing new — propagation lag is zero, ordering stable
    RegistrationShadowResult quiet = consumer.drainOnce(10);
    assertThat(quiet.examined()).isZero();
    assertThat(quiet.consumed()).isZero();
  }
}
