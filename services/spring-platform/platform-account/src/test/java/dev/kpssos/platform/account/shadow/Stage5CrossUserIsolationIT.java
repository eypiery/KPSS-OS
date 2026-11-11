package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.shadow.CanaryStandingProjection.AccessDecision;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — W2-E / Stage 5 LOCAL VALIDATION: the CROSS-USER ISOLATION matrix
 * (MIGRATION_ROADMAP.md §M12.4 Stage 5 "cross-user isolation + fail-closed tests"; PLATFORM_
 * ARCHITECTURE.md §MIG2 rule 16 — "Migration does not weaken Phase 12... cross-user (and
 * cross-Preparation) isolation... hold throughout"). Proves, through the REAL backbone path,
 * that one user's registration/event can never mutate, leak, authorize, or expose another
 * user's state — at the event payload, the durable receipt, the {@code AccountStanding} row,
 * the transition history, a point query, and the local canary access-check level.
 *
 * <p>Zero production-code changes. This is re-verification / additive validation evidence over
 * the accepted, unmodified W2-D implementation (composite {@code (append_xid, event_id)}
 * cursor, strict envelope validation, durable at-least-once receipt).
 */
class Stage5CrossUserIsolationIT {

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

  // ---- helpers ------------------------------------------------------------

  private long standingRows() {
    return admin.sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing").query(Long.class).single();
  }

  private long transitionRows() {
    return admin.sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition").query(Long.class).single();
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

  // ---- 1. many concurrent users never cross-contaminate -------------------

  @Test
  void twelveConcurrentUsersRegistrationsNeverCrossContaminateStandingOrAudit() {
    List<UUID> users = new ArrayList<>();
    for (int i = 0; i < 12; i++) {
      users.add(RegistrationEventFixtures.deterministicUser(500 + i));
    }
    for (UUID user : users) {
      harness.publish(RegistrationEventFixtures.registered(user));
    }

    consumer.drainToQuiescence(5, 10); // batchSize smaller than the population — forces multiple passes

    assertThat(standingRows()).as("exactly one standing row per user, none extra, none missing").isEqualTo(12);
    assertThat(transitionRows()).as("exactly one bootstrap transition per user").isEqualTo(12);
    assertThat(receipts()).isEqualTo(12);
    for (UUID user : users) {
      assertThat(standingOf(user)).as("user %s standing", user).contains("active");
    }
  }

  // ---- 2. same eventId, conflicting user/payload -> fail closed on cross-user mutation ----

  @Test
  void aSharedEventIdWithConflictingUsersNeverCreatesTheSecondUsersStanding() {
    // Two DIFFERENT transport rows (each its own backbone primary key) whose ENVELOPE JSON
    // both claim the SAME internal eventId (the consumer's dedup key is (consumer_name,
    // event_id) on that internal field, not the transport row). Stage 5 proved the SAFETY
    // property: the second (conflicting) user's standing is NEVER created, and the first user's
    // standing is never touched by the collision. Since V013 (Wave 2 gap S5 — the mechanism for
    // the Low finding W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING) the colliding claim is no longer
    // MASKED as a harmless duplicate: it is refused and counted as a CONFLICTING_REPLAY rejection.
    // Every safety assertion below is unchanged; only the masking expectation was inverted.
    UUID sharedEventId = UUID.randomUUID();
    UUID userX = RegistrationEventFixtures.deterministicUser(520);
    UUID userY = RegistrationEventFixtures.deterministicUser(521);

    harness.injectRawBackboneMessage(
        "account.registered", RegistrationEventFixtures.rawJson(userX, Map.of("eventId", sharedEventId.toString())));
    harness.injectRawBackboneMessage(
        "account.registered", RegistrationEventFixtures.rawJson(userY, Map.of("eventId", sharedEventId.toString())));

    RegistrationShadowConsumer.DrainSummary summary = consumer.drainToQuiescence(10, 5);

    assertThat(summary.haltedOnFailure()).isFalse();
    assertThat(summary.bootstrapCreated()).as("exactly one bootstrap effect for the shared eventId").isEqualTo(1);
    assertThat(summary.duplicates()).as("the colliding second claim is NOT masked as a duplicate").isZero();
    assertThat(summary.rejected()).as("the colliding second claim is refused, not a second mutation").isEqualTo(1);
    assertThat(summary.rejectionsByReason()).containsEntry(RegistrationEventRejection.Reason.CONFLICTING_REPLAY, 1);
    assertThat(summary.isCleanWindow(1)).as("a window with a conflicting replay is never clean").isFalse();
    assertThat(standingRows()).as("only ONE standing row exists in the whole database").isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);

    // whichever user settled first (append_xid order = insertion order here) owns the
    // standing; the critical property is that the OTHER user's standing was NEVER created.
    boolean xGotIt = standingOf(userX).isPresent();
    boolean yGotIt = standingOf(userY).isPresent();
    assertThat(xGotIt ^ yGotIt).as("exactly one of the two colliding users has a standing, never both, never neither").isTrue();
  }

  // ---- 3. point queries never return a foreign user's row, even with adjacent UUIDs ----

  @Test
  void aPointQueryForOneUserNeverReturnsAnAdjacentUsersRow() {
    UUID base = UUID.randomUUID();
    UUID userA = new UUID(base.getMostSignificantBits(), 1L);
    UUID userB = new UUID(base.getMostSignificantBits(), 2L); // deliberately adjacent to A

    harness.publish(RegistrationEventFixtures.registered(userA));
    harness.publish(RegistrationEventFixtures.registered(userB));
    consumer.drainToQuiescence(10, 5);

    assertThat(standingOf(userA)).contains("active");
    assertThat(standingOf(userB)).contains("active");

    long transitionsForA =
        admin
            .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid")
            .param(userA.toString())
            .query(Long.class)
            .single();
    long transitionsForB =
        admin
            .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid")
            .param(userB.toString())
            .query(Long.class)
            .single();
    assertThat(transitionsForA).isEqualTo(1);
    assertThat(transitionsForB).isEqualTo(1);
    assertThat(transitionRows()).as("no third/leaked row").isEqualTo(2);
  }

  // ---- 4. a receipt query for a never-registered user leaks nothing -------

  @Test
  void aReceiptLookupForANeverRegisteredUserFindsNothing() {
    UUID neverRegistered = RegistrationEventFixtures.deterministicUser(540);
    UUID randomEventId = UUID.randomUUID();
    assertThat(store.hasReceipt(ShadowConsumerName.REGISTRATION_SHADOW, randomEventId)).isFalse();
    assertThat(standingOf(neverRegistered)).isEmpty();
  }

  // ---- 5. the local canary access decision for one user is independent of another's ----

  @Test
  void theCanaryAccessDecisionForOneUserIsIndependentOfAnothersProjectedState() {
    CanaryStandingProjection canary =
        new CanaryStandingProjection(JdbcClient.create(harness.backboneReaderDataSource()), new ObjectMapper(), TELEMETRY);
    UUID userActive = RegistrationEventFixtures.deterministicUser(560);
    UUID userSuspended = RegistrationEventFixtures.deterministicUser(561);
    UUID userNeverSeen = RegistrationEventFixtures.deterministicUser(562);

    harness.publish(RegistrationEventFixtures.statusChanged(userActive, 0, "active", "reactivated"));
    harness.publish(RegistrationEventFixtures.statusChanged(userSuspended, 0, "suspended", "suspended"));
    canary.drain();

    assertThat(canary.checkAccess(userActive)).isEqualTo(AccessDecision.ALLOW);
    assertThat(canary.checkAccess(userSuspended)).as("a different user's ACTIVE projection must not leak into this decision")
        .isEqualTo(AccessDecision.DENY);
    assertThat(canary.checkAccess(userNeverSeen)).as("an unrelated unknown user fails closed regardless of the other two")
        .isEqualTo(AccessDecision.DENY);

    // projecting a THIRD user afterwards must not retroactively change the first two.
    UUID userLate = RegistrationEventFixtures.deterministicUser(563);
    harness.publish(RegistrationEventFixtures.statusChanged(userLate, 0, "active", "reactivated"));
    canary.drain();
    assertThat(canary.checkAccess(userActive)).isEqualTo(AccessDecision.ALLOW);
    assertThat(canary.checkAccess(userSuspended)).isEqualTo(AccessDecision.DENY);
  }

  // ---- 6. different eventIds, same user -> idempotency semantics remain correct ----

  @Test
  void theSameUserWithDifferentEventIdsStillYieldsOneStandingAndOneAuditFact() {
    UUID user = RegistrationEventFixtures.deterministicUser(580);
    harness.publish(RegistrationEventFixtures.registered(UUID.randomUUID(), user));
    harness.publish(RegistrationEventFixtures.registered(UUID.randomUUID(), user));
    harness.publish(RegistrationEventFixtures.registered(UUID.randomUUID(), user));
    consumer.drainToQuiescence(10, 5);

    assertThat(standingRows()).isEqualTo(1);
    assertThat(transitionRows()).isEqualTo(1);
    assertThat(receipts()).as("three distinct transport receipts, one business effect").isEqualTo(3);
  }
}
