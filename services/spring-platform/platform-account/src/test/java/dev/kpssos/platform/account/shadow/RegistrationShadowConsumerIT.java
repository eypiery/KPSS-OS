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

  /** Put an exact wire envelope on the REAL backbone transport table, then drain it. */
  private RegistrationShadowResult inject(UUID user, java.util.Map<String, Object> overrides) {
    harness.injectRawBackboneMessage(
        "account.registered", RegistrationEventFixtures.rawJson(user, overrides));
    return consumer.drainOnce(10);
  }

  private void assertRejectedWithNoEffect(RegistrationShadowResult result, RegistrationEventRejection.Reason reason) {
    assertThat(result.rejected()).as("the schema-invalid event was rejected").isGreaterThanOrEqualTo(1);
    assertThat(result.rejectionsByReason()).containsKey(reason);
    assertThat(result.consumed()).isZero();
    assertNoAccountEffect();
  }

  // ---- matrix ------------------------------------------------------------

  @Test // 1 + 2
  void aValidRegistrationThroughTheRealBackboneCreatesActiveAtZeroWithOneAuditFact() throws Exception {
    UUID user = RegistrationEventFixtures.deterministicUser(1);
    assertThat(harness.publish(RegistrationEventFixtures.registered(user)).published()).isEqualTo(1);
    assertThat(harness.backboneCount()).isEqualTo(1);

    // W2-D remediation (second re-audit) producer-contract proof: the fixture leaves
    // aggregateVersion/traceparent/tracestate unset — the REAL relay-published wire envelope
    // must OMIT those keys (never an explicit null), while causationId stays present-null.
    String rawEnvelopeJson =
        org.springframework.jdbc.core.simple.JdbcClient.create(harness.backboneAdminDataSource())
            .sql("SELECT envelope::text FROM platform_event_backbone LIMIT 1")
            .query(String.class)
            .single();
    com.fasterxml.jackson.databind.JsonNode envelopeNode = harness.mapper().readTree(rawEnvelopeJson);
    assertThat(envelopeNode.has("aggregateVersion")).as("aggregateVersion omitted, not null").isFalse();
    assertThat(envelopeNode.has("traceparent")).as("traceparent omitted, not null").isFalse();
    assertThat(envelopeNode.has("tracestate")).as("tracestate omitted, not null").isFalse();
    assertThat(envelopeNode.has("causationId")).as("causationId stays a present key").isTrue();
    assertThat(envelopeNode.get("causationId").isNull()).as("causationId stays explicit null (root event)").isTrue();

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

  // ---- W2-D remediation: W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS -------------
  // The full known-field contract attack matrix, each event travelling the REAL local backbone
  // (row in platform_event_backbone, polled by RegistrationBackboneReader). Every invalid
  // event: rejected > 0, 0 new AccountStanding, 0 transition, 0 durable success receipt.

  @Test
  void aMissingCausationIdKeyIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(
            RegistrationEventFixtures.deterministicUser(40),
            java.util.Map.of("causationId", RegistrationEventFixtures.REMOVE)),
        RegistrationEventRejection.Reason.INVALID_CAUSATION_ID);
  }

  @Test
  void anInvalidCausationIdValueIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(41), java.util.Map.of("causationId", "not a lineage!")),
        RegistrationEventRejection.Reason.INVALID_CAUSATION_ID);
  }

  @Test
  void anInvalidCorrelationIdIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(42), java.util.Map.of("correlationId", "white space")),
        RegistrationEventRejection.Reason.INVALID_LINEAGE);
  }

  @Test
  void aMalformedEventIdIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(43), java.util.Map.of("eventId", "00000000-not-a-uuid")),
        RegistrationEventRejection.Reason.MALFORMED_EVENT_ID);
  }

  @Test
  void aMissingProducerIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(
            RegistrationEventFixtures.deterministicUser(44),
            java.util.Map.of("producer", RegistrationEventFixtures.REMOVE)),
        RegistrationEventRejection.Reason.MISSING_REQUIRED_FIELD);
  }

  @Test
  void anEmptyProducerIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(45), java.util.Map.of("producer", "")),
        RegistrationEventRejection.Reason.MISSING_REQUIRED_FIELD);
  }

  @Test
  void aWrongAggregateTypeIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(46), java.util.Map.of("aggregateType", "user")),
        RegistrationEventRejection.Reason.MALFORMED_ENVELOPE);
  }

  @Test
  void aWhitespacePaddedAggregateIdUuidIsRejectedNeverTrimmed() {
    UUID user = RegistrationEventFixtures.deterministicUser(47);
    assertRejectedWithNoEffect(
        inject(user, java.util.Map.of("aggregateId", " " + user + " ")),
        RegistrationEventRejection.Reason.MALFORMED_ENVELOPE);
  }

  @Test
  void aWhitespacePaddedPayloadUserIdUuidIsRejectedNeverTrimmed() {
    UUID user = RegistrationEventFixtures.deterministicUser(48);
    assertRejectedWithNoEffect(
        inject(user, java.util.Map.of("payload", java.util.Map.of("userId", " " + user + " "))),
        RegistrationEventRejection.Reason.INVALID_USER_UUID);
  }

  @Test
  void anAggregateIdThatDisagreesWithPayloadUserIdIsRejectedBeforeAnyAccountEffect() {
    UUID user = RegistrationEventFixtures.deterministicUser(49);
    UUID other = RegistrationEventFixtures.deterministicUser(50);
    assertRejectedWithNoEffect(
        inject(user, java.util.Map.of("payload", java.util.Map.of("userId", other.toString()))),
        RegistrationEventRejection.Reason.PAYLOAD_MISMATCH);
  }

  @Test
  void anInvalidTraceparentIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(51), java.util.Map.of("traceparent", "00-abc-def-01")),
        RegistrationEventRejection.Reason.INVALID_TRACEPARENT);
  }

  @Test
  void aMalformedLengthTraceparentIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(
            RegistrationEventFixtures.deterministicUser(52),
            java.util.Map.of("traceparent", "00-0af7651916cd43dd8448eb211c80319c-b7ad6b71-01")),
        RegistrationEventRejection.Reason.INVALID_TRACEPARENT);
  }

  @Test
  void anInvalidTracestateIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(53), java.util.Map.of("tracestate", "has\ttab")),
        RegistrationEventRejection.Reason.INVALID_TRACESTATE);
  }

  @Test
  void aNonAsciiTracestateIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(54), java.util.Map.of("tracestate", "kpss=é")),
        RegistrationEventRejection.Reason.INVALID_TRACESTATE);
  }

  @Test
  void aNegativeAggregateVersionIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(55), java.util.Map.of("aggregateVersion", -1)),
        RegistrationEventRejection.Reason.INVALID_AGGREGATE_VERSION);
  }

  @Test
  void aWrongTypeAggregateVersionIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(56), java.util.Map.of("aggregateVersion", "seven")),
        RegistrationEventRejection.Reason.INVALID_AGGREGATE_VERSION);
  }

  @Test
  void aNonRfc3339OccurredAtIsRejectedBeforeAnyAccountEffect() {
    assertRejectedWithNoEffect(
        inject(RegistrationEventFixtures.deterministicUser(57), java.util.Map.of("occurredAt", "2026-09-07T12:00:00")),
        RegistrationEventRejection.Reason.INVALID_TIMESTAMP);
  }

  // ---- retained: valid + tolerant-reader variants still pass -------------

  @Test
  void aRootEventWithAnExplicitNullCausationIdIsConsumed() {
    UUID user = RegistrationEventFixtures.deterministicUser(58);
    RegistrationShadowResult result =
        inject(user, java.util.Map.of("causationId", RegistrationEventFixtures.EXPLICIT_NULL));
    assertThat(result.consumed()).isEqualTo(1);
    assertThat(standingOf(user)).contains("active");
    assertThat(receipts()).isEqualTo(1);
  }

  @Test
  void anUnknownExtraEnvelopeFieldIsToleratedAndConsumed() {
    UUID user = RegistrationEventFixtures.deterministicUser(59);
    RegistrationShadowResult result = inject(user, java.util.Map.of("somethingTheProducerAdded", "later"));
    assertThat(result.consumed()).isEqualTo(1);
    assertThat(standingOf(user)).contains("active");
  }

  @Test
  void aSameMajorMinorPatchEnvelopeVersionIsConsumed() {
    UUID user = RegistrationEventFixtures.deterministicUser(60);
    RegistrationShadowResult result = inject(user, java.util.Map.of("version", "1.7.3"));
    assertThat(result.consumed()).isEqualTo(1);
    assertThat(standingOf(user)).contains("active");
  }

  @Test
  void aValidAggregateVersionOnARegistrationEventIsConsumed() {
    UUID user = RegistrationEventFixtures.deterministicUser(61);
    RegistrationShadowResult result = inject(user, java.util.Map.of("aggregateVersion", 0));
    assertThat(result.consumed()).isEqualTo(1);
    assertThat(standingOf(user)).contains("active");
  }

  // ---- W2-D remediation (third re-audit): W2_D_ENVELOPE_SCHEMA_VALIDATION_GAPS ------------
  // separator-domain defect -- every canonical-valid Unicode date/time separator, injected as
  // an exact wire envelope through the REAL backbone, must be CONSUMED (not rejected). Every
  // codepoint is built via Character.toChars(int) from an explicit hex literal -- never a raw
  // embedded Unicode character.

  private static String occurredAtWithSeparator(int separatorCodepoint) {
    return "2026-09-11" + new String(Character.toChars(separatorCodepoint)) + "00:00:00Z";
  }

  @Test
  void everyCanonicalUnicodeSeparatorIsConsumedThroughTheRealBackbone() {
    // the full ECMAScript \s WhiteSpace/LineTerminator domain ajv-formats' /t|\s/i resolves
    // to (see RegistrationEventValidator's DATE_TIME_SEPARATOR javadoc), one user per
    // separator so each gets its own standing/receipt.
    int[] canonicalSeparators = {
      'T', 't', 0x0020, 0x0009, 0x000A, 0x000B, 0x000C, 0x000D, 0x00A0, 0x1680,
      0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200A,
      0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF,
    };
    int userSeed = 70;
    for (int separator : canonicalSeparators) {
      UUID user = RegistrationEventFixtures.deterministicUser(userSeed++);
      String occurredAt = occurredAtWithSeparator(separator);
      RegistrationShadowResult result = inject(user, java.util.Map.of("occurredAt", occurredAt));
      assertThat(result.consumed())
          .as("canonical-valid separator U+%04X must be CONSUMED, not rejected", separator)
          .isEqualTo(1);
      assertThat(standingOf(user)).as("separator U+%04X -> active standing", separator).contains("active");
    }
  }

  @Test
  void everyCanonicalUnicodeSeparatorRegistrationYieldsOneStandingOneTransitionOneReceipt() {
    UUID user = RegistrationEventFixtures.deterministicUser(97);
    String occurredAt = occurredAtWithSeparator(0x00A0); // NO-BREAK SPACE
    RegistrationShadowResult result = inject(user, java.util.Map.of("occurredAt", occurredAt));

    assertThat(result.bootstrapCreated()).isEqualTo(1);
    assertThat(standingOf(user)).contains("active");
    assertThat(statusVersionOf(user)).isZero();
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test
  void aLookalikeNonWhitespaceSeparatorControlIsRejectedThroughTheRealBackbone() {
    // adversarial separators that LOOK like whitespace but are NOT in the ECMAScript \s
    // domain -- must still reject, proving the fix is not simply over-accepting.
    int[] adversarialSeparators = {0x200B, 0x2060, 0x00AD, 0x180E, 'x', '5', '-'};
    int userSeed = 200;
    for (int separator : adversarialSeparators) {
      UUID user = RegistrationEventFixtures.deterministicUser(userSeed++);
      String occurredAt = occurredAtWithSeparator(separator);
      RegistrationShadowResult result = inject(user, java.util.Map.of("occurredAt", occurredAt));
      assertRejectedWithNoEffect(result, RegistrationEventRejection.Reason.INVALID_TIMESTAMP);
    }
  }
}
