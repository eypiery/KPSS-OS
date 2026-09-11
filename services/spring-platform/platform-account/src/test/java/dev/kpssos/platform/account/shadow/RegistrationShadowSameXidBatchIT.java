package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.ArrayList;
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
 * Real PostgreSQL 17 — the W2-D remediation of {@code W2_D_XID_CURSOR_NON_UNIQUE_ROW_LOSS}
 * (second Codex re-audit).
 *
 * <p>{@code append_xid} identifies a TRANSACTION, not a row: several {@code
 * platform_event_backbone} rows inserted by ONE transaction share the SAME {@code append_xid}.
 * The rejected candidate's cursor was keyed on {@code append_xid} alone
 * ({@code append_xid > cursor.appendXid()}), so once ANY row of a same-{@code append_xid}
 * batch was consumed the cursor advanced past the ENTIRE {@code append_xid} value —
 * permanently stranding every unconsumed sibling. The fix orders/pages by the ROW pair
 * {@code (append_xid, event_id)}; every test below proves zero rows are ever skipped, for
 * batch sizes both below and above (and evenly dividing / not dividing) the same-transaction
 * row count.
 */
class RegistrationShadowSameXidBatchIT {

  private AccountLifecycleProvisioning account;
  private ShadowBackboneHarness harness;
  private RegistrationShadowConsumer consumer;
  private DataSource backboneAdmin;
  private JdbcClient admin;
  private PostgresAccountRegistrationShadowStore store;

  private static final AccountRegistrationShadowTelemetry TELEMETRY =
      new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    harness = new ShadowBackboneHarness();
    backboneAdmin = harness.backboneAdminDataSource();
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

  /** Insert {@code count} account.registered rows for freshly-generated users in ONE transaction (ONE append_xid). */
  private List<UUID> insertRegisteredBatchInOneTransaction(int count) throws Exception {
    List<UUID> users = new ArrayList<>(count);
    try (Connection c = backboneAdmin.getConnection()) {
      c.setAutoCommit(false);
      try (PreparedStatement ps =
          c.prepareStatement(
              "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                  + " VALUES (?::uuid, 'account.registered', ?, ?::jsonb)")) {
        for (int i = 0; i < count; i++) {
          UUID user = UUID.randomUUID();
          users.add(user);
          String json = RegistrationEventFixtures.rawJson(user, Map.of("eventId", UUID.randomUUID().toString()));
          ps.setString(1, UUID.randomUUID().toString());
          ps.setString(2, json);
          ps.setString(3, json);
          ps.addBatch();
        }
        ps.executeBatch();
      }
      c.commit();
    }
    return users;
  }

  private void assertSameAppendXid(int expectedRowCount) {
    long distinct =
        JdbcClient.create(backboneAdmin)
            .sql("SELECT count(DISTINCT append_xid) FROM platform_event_backbone WHERE event_type = 'account.registered'")
            .query(Long.class)
            .single();
    assertThat(distinct).as("every row shares exactly one append_xid").isEqualTo(1L);
    long rows =
        JdbcClient.create(backboneAdmin)
            .sql("SELECT count(*) FROM platform_event_backbone WHERE event_type = 'account.registered'")
            .query(Long.class)
            .single();
    assertThat(rows).isEqualTo(expectedRowCount);
  }

  // ---- attack matrix --------------------------------------------------

  @Test // 1 — 3 rows, same XID, batchSize=1
  void threeRowsSameXidBatchSizeOneConsumesAllThree() throws Exception {
    List<UUID> users = insertRegisteredBatchInOneTransaction(3);
    assertSameAppendXid(3);

    int guard = 0;
    while (consumer.backlog() > 0 && guard++ < 20) {
      consumer.drainOnce(1);
    }

    assertThat(consumer.backlog()).as("nothing skipped").isZero();
    assertThat(standingRows()).isEqualTo(3);
    users.forEach(u -> assertThat(standingOf(u)).contains("active"));
    assertThat(receipts()).isEqualTo(3);
  }

  @Test // 2 — 4 rows, same XID, batchSize=2
  void fourRowsSameXidBatchSizeTwoConsumesAllFour() throws Exception {
    List<UUID> users = insertRegisteredBatchInOneTransaction(4);
    assertSameAppendXid(4);

    RegistrationShadowConsumer.DrainSummary drained = consumer.drainToQuiescence(2, 10);

    assertThat(drained.haltedOnFailure()).isFalse();
    assertThat(consumer.backlog()).isZero();
    assertThat(standingRows()).isEqualTo(4);
    users.forEach(u -> assertThat(standingOf(u)).contains("active"));
    assertThat(receipts()).isEqualTo(4);
  }

  @Test // 3 — 503 rows, same XID, batchSize=500 (crosses the MAX_BATCH boundary)
  void fiveHundredThreeRowsSameXidBatchSizeFiveHundredConsumesAll() throws Exception {
    List<UUID> users = insertRegisteredBatchInOneTransaction(503);
    assertSameAppendXid(503);

    RegistrationShadowConsumer.DrainSummary drained = consumer.drainToQuiescence(500, 10);

    assertThat(drained.haltedOnFailure()).isFalse();
    assertThat(consumer.backlog()).as("no row permanently skipped past the 500-row page boundary").isZero();
    assertThat(standingRows()).isEqualTo(503);
    assertThat(receipts()).isEqualTo(503);
    // spot-check a sample rather than 503 individual queries
    assertThat(standingOf(users.get(0))).contains("active");
    assertThat(standingOf(users.get(250))).contains("active");
    assertThat(standingOf(users.get(502))).contains("active");
  }

  @Test // 4 — account.registered A, an unrelated event type, account.registered B — one XID
  void aMixedEventTypeTransactionStillConsumesBothRegistrationSiblings() throws Exception {
    UUID a = UUID.randomUUID();
    UUID b = UUID.randomUUID();
    try (Connection c = backboneAdmin.getConnection()) {
      c.setAutoCommit(false);
      String jsonA = RegistrationEventFixtures.rawJson(a, Map.of("eventId", UUID.randomUUID().toString()));
      String jsonB = RegistrationEventFixtures.rawJson(b, Map.of("eventId", UUID.randomUUID().toString()));
      try (PreparedStatement ps =
          c.prepareStatement(
              "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                  + " VALUES (?::uuid, ?, ?, ?::jsonb)")) {
        ps.setString(1, UUID.randomUUID().toString());
        ps.setString(2, "account.registered");
        ps.setString(3, jsonA);
        ps.setString(4, jsonA);
        ps.addBatch();

        ps.setString(1, UUID.randomUUID().toString());
        ps.setString(2, "platform.other");
        ps.setString(3, "{\"irrelevant\":true}");
        ps.setString(4, "{\"irrelevant\":true}");
        ps.addBatch();

        ps.setString(1, UUID.randomUUID().toString());
        ps.setString(2, "account.registered");
        ps.setString(3, jsonB);
        ps.setString(4, jsonB);
        ps.addBatch();

        ps.executeBatch();
      }
      c.commit();
    }

    int guard = 0;
    while (consumer.backlog() > 0 && guard++ < 10) {
      consumer.drainOnce(1);
    }

    assertThat(consumer.backlog()).isZero();
    assertThat(standingOf(a)).as("A consumed despite the interspersed unrelated event type").contains("active");
    assertThat(standingOf(b)).as("B consumed despite the interspersed unrelated event type").contains("active");
    assertThat(standingRows()).isEqualTo(2);
    assertThat(receipts()).isEqualTo(2);
  }

  @Test // 5 — a legacy same-append_xid backfill (pre-existing rows written before the column existed)
  void legacyRowsBackfilledToOneSharedAppendXidAreAllConsumed() throws Exception {
    JdbcClient bb = JdbcClient.create(backboneAdmin);
    // simulate the pre-remediation table shape: drop the column (and its dependent indexes).
    bb.sql("ALTER TABLE platform_event_backbone DROP COLUMN append_xid").update();

    List<UUID> users = new ArrayList<>();
    try (Connection c = backboneAdmin.getConnection()) {
      c.setAutoCommit(false);
      try (PreparedStatement ps =
          c.prepareStatement(
              "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                  + " VALUES (?::uuid, 'account.registered', ?, ?::jsonb)")) {
        for (int i = 0; i < 6; i++) {
          UUID user = UUID.randomUUID();
          users.add(user);
          String json = RegistrationEventFixtures.rawJson(user, Map.of("eventId", UUID.randomUUID().toString()));
          ps.setString(1, UUID.randomUUID().toString());
          ps.setString(2, json);
          ps.setString(3, json);
          ps.addBatch();
        }
        ps.executeBatch();
      }
      c.commit();
    }

    // re-run the additive schema bootstrap (a fresh PostgresEventBackbone's constructor calls
    // it) — this is the ONE UPDATE ... WHERE append_xid IS NULL backfill statement, a single
    // transaction, so every legacy row gets ONE shared xid.
    new PostgresEventBackbone(backboneAdmin, new ObjectMapper());
    assertSameAppendXid(6);

    int guard = 0;
    while (consumer.backlog() > 0 && guard++ < 20) {
      consumer.drainOnce(1);
    }

    assertThat(consumer.backlog()).as("every backfilled legacy row consumed, none skipped").isZero();
    assertThat(standingRows()).isEqualTo(6);
    users.forEach(u -> assertThat(standingOf(u)).contains("active"));
    assertThat(receipts()).isEqualTo(6);
  }

  @Test // 6 — same XID, event_id ordering is an arbitrary/unsorted UUID domain, not insertion order
  void sameXidWithArbitraryUuidOrderingTraversesEveryRow() throws Exception {
    // deliberately extreme UUIDs so lexical event_id order does NOT match insertion order.
    List<UUID> forcedEventIds =
        List.of(
            new UUID(-1L, -1L), // highest possible
            new UUID(0L, 1L), // near-lowest
            new UUID(0x7fffffffffffffffL, 0L)); // middle
    List<UUID> users = new ArrayList<>();
    try (Connection c = backboneAdmin.getConnection()) {
      c.setAutoCommit(false);
      try (PreparedStatement ps =
          c.prepareStatement(
              "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                  + " VALUES (?::uuid, 'account.registered', ?, ?::jsonb)")) {
        for (UUID transportEventId : forcedEventIds) {
          UUID user = UUID.randomUUID();
          users.add(user);
          String json = RegistrationEventFixtures.rawJson(user, Map.of("eventId", UUID.randomUUID().toString()));
          ps.setString(1, transportEventId.toString());
          ps.setString(2, json);
          ps.setString(3, json);
          ps.addBatch();
        }
        ps.executeBatch();
      }
      c.commit();
    }
    assertSameAppendXid(3);

    int guard = 0;
    while (consumer.backlog() > 0 && guard++ < 10) {
      consumer.drainOnce(1);
    }

    assertThat(consumer.backlog()).as("the event_id tie-breaker visits every row regardless of value ordering").isZero();
    assertThat(standingRows()).isEqualTo(3);
    users.forEach(u -> assertThat(standingOf(u)).contains("active"));
    assertThat(receipts()).isEqualTo(3);
  }
}
