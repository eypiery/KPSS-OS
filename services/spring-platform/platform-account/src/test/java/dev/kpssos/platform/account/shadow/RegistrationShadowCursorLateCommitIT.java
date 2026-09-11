package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W2-D remediation of {@code W2_D_CURSOR_LATE_COMMIT_INVISIBILITY}.
 *
 * <p>The rejected candidate's consumer keyed its cursor off {@code (published_at, event_id)}.
 * {@code published_at} is {@code transaction_timestamp()} — transaction START time, not commit
 * order — so an event written by a long-running transaction that STARTED early but COMMITTED
 * late sorts BEHIND a cursor the live consumer already advanced, and stays permanently
 * invisible until a restart / {@code resetCursor}.
 *
 * <p>The fix keys the cursor off {@code append_xid} (the inserting transaction's non-wrapping
 * id) and advances only past positions below the transaction visibility horizon
 * ({@code pg_snapshot_xmin(pg_current_snapshot())}). A position an in-flight transaction could
 * still fill is never crossed; when that transaction finally commits, its row is delivered in
 * {@code append_xid} order. Every test below drains a LIVE consumer and NEVER calls
 * {@code resetCursor()} / restarts it.
 */
class RegistrationShadowCursorLateCommitIT {

  private AccountLifecycleProvisioning account;
  private ShadowBackboneHarness harness;
  private RegistrationShadowConsumer consumer;
  private JdbcClient admin;
  private DataSource backboneAdmin;

  private static final AccountRegistrationShadowTelemetry TELEMETRY =
      new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    harness = new ShadowBackboneHarness();
    backboneAdmin = harness.backboneAdminDataSource();
    consumer =
        new RegistrationShadowConsumer(
            harness.reader(),
            new RegistrationEventValidator(new ObjectMapper()),
            new PostgresAccountRegistrationShadowStore(account.runtimeDataSource().dataSource()),
            TELEMETRY);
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

  // ---- helpers ----------------------------------------------------------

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
    return new PostgresAccountRegistrationShadowStore(account.runtimeDataSource().dataSource())
        .receiptCount(ShadowConsumerName.REGISTRATION_SHADOW);
  }

  /** Open a manually-controlled backbone transaction, INSERT a registration for {@code user}, DO NOT commit. */
  private Connection openInsertHold(UUID user) throws Exception {
    Connection c = backboneAdmin.getConnection();
    c.setAutoCommit(false);
    String json = RegistrationEventFixtures.rawJson(user, Map.of("eventId", UUID.randomUUID().toString()));
    try (PreparedStatement ps =
        c.prepareStatement(
            "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                + " VALUES (?::uuid, 'account.registered', ?, ?::jsonb)")) {
      ps.setString(1, UUID.randomUUID().toString());
      ps.setString(2, json);
      ps.setString(3, json);
      ps.executeUpdate();
    }
    return c;
  }

  private void commitAndClose(Connection c) throws Exception {
    c.commit();
    c.close();
  }

  // ---- attack matrix --------------------------------------------------

  @Test // 1 — a late-committed older transaction's event is consumed without reset/restart
  void anEventCommittedLateByAnEarlierTransactionIsNeverPermanentlyInvisible() throws Exception {
    UUID late = RegistrationEventFixtures.deterministicUser(1); // written first, committed last
    UUID early = RegistrationEventFixtures.deterministicUser(2); // written second, committed first

    Connection t1 = openInsertHold(late); // T1 started first, append_xid is the LOWEST, still open
    harness.publish(RegistrationEventFixtures.registered(early)); // T2: a later append_xid, commits now

    // While T1 holds the horizon down, the live consumer must NOT advance past T1's position —
    // it sees nothing settled, and backlog is truthful about the committed-but-blocked work.
    RegistrationShadowResult blocked = consumer.drainOnce(10);
    assertThat(blocked.examined()).as("nothing crossed while an earlier transaction is in flight").isZero();
    assertThat(consumer.backlog()).as("the committed 'early' event is owed").isGreaterThanOrEqualTo(1);
    assertThat(standingRows()).isZero();

    commitAndClose(t1); // T1 finally commits — its append_xid is BELOW 'early'

    RegistrationShadowConsumer.DrainSummary drained = consumer.drainToQuiescence(10, 8); // NO resetCursor
    assertThat(drained.haltedOnFailure()).isFalse();
    assertThat(drained.consumed()).isEqualTo(2);
    assertThat(standingOf(late)).as("the late-committed older event was delivered").contains("active");
    assertThat(standingOf(early)).contains("active");
    assertThat(consumer.backlog()).isZero();
    assertThat(receipts()).isEqualTo(2);
  }

  @Test // 2 — equal published_at, later commit, lower UUID: append_xid order still wins, no skip
  void anEqualTimestampLaterCommitWithALowerUuidIsNotSkipped() throws Exception {
    UUID a = new UUID(0L, 1L); // deliberately the LOWEST possible UUID
    UUID b = new UUID(-1L, -1L); // the HIGHEST

    Connection first = openInsertHold(a); // append_xid lower, commits LAST
    Connection second = openInsertHold(b); // append_xid higher, commits FIRST
    commitAndClose(second);
    // 'a' is still uncommitted and holds the horizon; nothing is deliverable yet
    assertThat(consumer.drainOnce(10).examined()).isZero();
    commitAndClose(first);

    RegistrationShadowConsumer.DrainSummary drained = consumer.drainToQuiescence(10, 8);
    assertThat(drained.consumed()).isEqualTo(2);
    assertThat(standingOf(a)).contains("active");
    assertThat(standingOf(b)).contains("active");
    assertThat(receipts()).isEqualTo(2);
  }

  @Test // 3 — batchSize = 1 never skips a position
  void aBatchSizeOfOneConsumesEveryCommittedEventInOrder() throws Exception {
    List<UUID> users =
        List.of(
            RegistrationEventFixtures.deterministicUser(10),
            RegistrationEventFixtures.deterministicUser(11),
            RegistrationEventFixtures.deterministicUser(12),
            RegistrationEventFixtures.deterministicUser(13));

    Connection hold = openInsertHold(users.get(0)); // lowest append_xid, commits last
    for (int i = 1; i < users.size(); i++) {
      harness.publish(RegistrationEventFixtures.registered(users.get(i)));
    }
    commitAndClose(hold);

    int guard = 0;
    while (consumer.backlog() > 0 && guard++ < 50) {
      consumer.drainOnce(1); // batchSize = 1
    }
    assertThat(consumer.backlog()).isZero();
    assertThat(standingRows()).isEqualTo(4);
    users.forEach(u -> assertThat(standingOf(u)).contains("active"));
    assertThat(receipts()).isEqualTo(4);
  }

  @Test // 4 — multiple concurrent producers: every committed event is eventually consumed
  void everyEventFromMultipleConcurrentProducersIsEventuallyConsumed() throws Exception {
    UUID u1 = RegistrationEventFixtures.deterministicUser(20);
    UUID u2 = RegistrationEventFixtures.deterministicUser(21);
    UUID u3 = RegistrationEventFixtures.deterministicUser(22);

    Connection p1 = openInsertHold(u1);
    Connection p2 = openInsertHold(u2);
    Connection p3 = openInsertHold(u3);
    // commit in REVERSE order of start (p3, then p1, then p2)
    commitAndClose(p3);
    consumer.drainOnce(10); // p1 & p2 still hold the horizon — nothing deliverable
    commitAndClose(p1);
    consumer.drainOnce(10); // p2 still open
    commitAndClose(p2);

    RegistrationShadowConsumer.DrainSummary drained = consumer.drainToQuiescence(10, 10);
    assertThat(drained.haltedOnFailure()).isFalse();
    assertThat(standingRows()).as("every committed event from every producer was consumed").isEqualTo(3);
    assertThat(standingOf(u1)).contains("active");
    assertThat(standingOf(u2)).contains("active");
    assertThat(standingOf(u3)).contains("active");
    assertThat(consumer.backlog()).isZero();
    assertThat(receipts()).isEqualTo(3);
  }

  @Test // 5 — polling between producer commits loses nothing
  void pollingBetweenProducerCommitsLosesNoEvent() throws Exception {
    UUID u1 = RegistrationEventFixtures.deterministicUser(30);
    UUID u2 = RegistrationEventFixtures.deterministicUser(31);
    UUID u3 = RegistrationEventFixtures.deterministicUser(32);

    harness.publish(RegistrationEventFixtures.registered(u1));
    consumer.drainOnce(10);
    assertThat(standingOf(u1)).contains("active");

    harness.publish(RegistrationEventFixtures.registered(u2));
    consumer.drainOnce(10);
    assertThat(standingOf(u2)).contains("active");

    harness.publish(RegistrationEventFixtures.registered(u3));
    consumer.drainToQuiescence(10, 5);

    assertThat(standingRows()).isEqualTo(3);
    assertThat(consumer.backlog()).isZero();
    assertThat(receipts()).isEqualTo(3);
  }

  @Test // 6 — backlog / clean-window can never report zero while a committed event is unseen
  void theCleanWindowNeverReportsZeroWhileACommittedEventIsUnseen() throws Exception {
    UUID blocked = RegistrationEventFixtures.deterministicUser(40);
    UUID visible = RegistrationEventFixtures.deterministicUser(41);

    Connection hold = openInsertHold(blocked); // lowest append_xid, uncommitted
    harness.publish(RegistrationEventFixtures.registered(visible)); // committed, but sorts AFTER 'blocked'

    // 'visible' is committed yet the horizon (pinned by 'hold') keeps it undeliverable;
    // drainToQuiescence must NOT claim a clean window.
    RegistrationShadowConsumer.DrainSummary premature = consumer.drainToQuiescence(10, 3);
    assertThat(premature.backlogRemaining()).as("a committed event is still owed").isGreaterThanOrEqualTo(1);
    assertThat(consumer.backlog()).isGreaterThanOrEqualTo(1);
    assertThat(standingRows()).isZero();

    commitAndClose(hold);

    RegistrationShadowConsumer.DrainSummary settled = consumer.drainToQuiescence(10, 8);
    assertThat(settled.backlogRemaining()).isZero();
    assertThat(standingRows()).isEqualTo(2);
    assertThat(receipts()).isEqualTo(2);
  }
}
