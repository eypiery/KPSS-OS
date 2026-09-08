package dev.kpssos.platform.foundation.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real PostgreSQL 17 — the transactional outbox + bounded relay convention (§M9.3 / §J16).
 * The backbone lives in its OWN database (transport infra). Adversarial scenarios per the
 * exit gate: same-tx rollback, SKIP LOCKED, publish-before-mark, at-least-once duplicate
 * recovery, fail-closed content conflict, graceful shutdown.
 */
class OutboxRelayIT {

  private String sourceDb;
  private String backboneDb;
  private HikariDataSource sourceDs;
  private HikariDataSource backboneDs;
  private JdbcClient sourceJdbc;
  private OutboxStore store;
  private PostgresEventBackbone backbone;
  private DataSourceTransactionManager sourceTxManager;
  private OutboxRelay relay;
  private final ObjectMapper mapper = new ObjectMapper();
  private final StructuredLogger log = TestLoggers.noop();

  @BeforeEach
  void setUp() {
    sourceDb = "obx_src_" + Long.toHexString(System.nanoTime());
    backboneDb = "obx_bb_" + Long.toHexString(System.nanoTime());
    sourceDs = PostgresSupport.dataSource(PostgresSupport.createDatabase(sourceDb),
        PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    backboneDs = PostgresSupport.dataSource(PostgresSupport.createDatabase(backboneDb),
        PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    sourceJdbc = JdbcClient.create(sourceDs);

    sourceJdbc.sql(
        """
        CREATE TABLE platform_outbox (
          event_id UUID PRIMARY KEY, event_type TEXT NOT NULL, contract_version TEXT NOT NULL,
          aggregate_type TEXT NOT NULL, aggregate_id TEXT NOT NULL, envelope JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), processed_at TIMESTAMPTZ,
          attempt_count INTEGER NOT NULL DEFAULT 0, last_error TEXT,
          CONSTRAINT chk_env CHECK (pg_column_size(envelope) <= 16384))
        """).update();
    sourceJdbc.sql("CREATE TABLE synthetic_state (id UUID PRIMARY KEY, note TEXT NOT NULL)").update();

    store = new OutboxStore(sourceJdbc, mapper);
    backbone = new PostgresEventBackbone(backboneDs, mapper);
    sourceTxManager = new DataSourceTransactionManager(sourceDs);
    relay = new OutboxRelay(store, backbone, sourceTxManager);
  }

  @AfterEach
  void tearDown() {
    sourceDs.close();
    backboneDs.close();
    PostgresSupport.dropDatabaseIfExists(sourceDb);
    PostgresSupport.dropDatabaseIfExists(backboneDb);
  }

  private OutboxEnvelope canary(String aggregateId) {
    return NeutralEnvelopes.canary(aggregateId, Map.of("marker", aggregateId));
  }

  private void appendInSameTxAsState(String note, OutboxEnvelope envelope, boolean forceOutboxFailure) {
    new TransactionTemplate(sourceTxManager)
        .executeWithoutResult(
            status -> {
              String stateId = UUID.randomUUID().toString();
              sourceJdbc.sql("INSERT INTO synthetic_state (id, note) VALUES (?::uuid, ?)")
                  .params(stateId, note).update();
              store.append(envelope);
              if (forceOutboxFailure) {
                store.append(envelope); // duplicate PK -> whole tx rolls back
              }
            });
  }

  @Test
  void stateAndOutboxCommitInOneTransaction() {
    OutboxEnvelope envelope = canary("agg-1");
    appendInSameTxAsState("committed", envelope, false);

    assertThat(sourceJdbc.sql("SELECT count(*)::int FROM synthetic_state").query(Integer.class).single()).isEqualTo(1);
    assertThat(store.find(envelope.eventId())).isPresent();
  }

  @Test
  void outboxFailureRollsBackTheStateMutation() {
    OutboxEnvelope envelope = canary("agg-1");
    assertThatThrownBy(() -> appendInSameTxAsState("should-roll-back", envelope, true)).isInstanceOf(RuntimeException.class);

    assertThat(sourceJdbc.sql("SELECT count(*)::int FROM synthetic_state").query(Integer.class).single()).isZero();
    assertThat(sourceJdbc.sql("SELECT count(*)::int FROM platform_outbox").query(Integer.class).single()).isZero();
  }

  @Test
  void relayPublishesBeforeMarkingAndIsAtLeastOnce() {
    OutboxEnvelope a = canary("agg-a");
    OutboxEnvelope b = canary("agg-b");
    appendInSameTxAsState("a", a, false);
    appendInSameTxAsState("b", b, false);

    RelayResult result = relay.drainOnce(10);
    assertThat(result.claimed()).isEqualTo(2);
    assertThat(result.published()).isEqualTo(2);
    assertThat(backbone.contains(a.eventId())).isTrue();
    assertThat(backbone.contains(b.eventId())).isTrue();
    assertThat(pending()).isZero();

    // A second drain is a clean no-op.
    assertThat(relay.drainOnce(10).claimed()).isZero();
  }

  @Test
  void twoRelayWorkersMakeDisjointSkipLockedClaims() throws InterruptedException {
    for (int i = 0; i < 12; i++) {
      appendInSameTxAsState("e" + i, canary("agg-" + i), false);
    }
    List<Integer> claims = new CopyOnWriteArrayList<>();
    CountDownLatch start = new CountDownLatch(1);
    CountDownLatch done = new CountDownLatch(2);
    Runnable worker =
        () -> {
          OutboxRelay w = new OutboxRelay(new OutboxStore(sourceJdbc, mapper), backbone, sourceTxManager);
          try {
            start.await();
            int total = 0;
            RelayResult r;
            while ((r = w.drainOnce(4)).claimed() > 0) {
              total += r.claimed();
            }
            claims.add(total);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          } finally {
            done.countDown();
          }
        };
    new Thread(worker).start();
    new Thread(worker).start();
    start.countDown();
    assertThat(done.await(20, TimeUnit.SECONDS)).isTrue();

    assertThat(claims.stream().mapToInt(Integer::intValue).sum()).isEqualTo(12);
    assertThat(backbone.count()).isEqualTo(12L);
    assertThat(pending()).isZero();
  }

  @Test
  void ordinaryPublishFailureLeavesTheRowRetryable() {
    OutboxEnvelope a = canary("agg-a");
    appendInSameTxAsState("a", a, false);

    EventBackbone flaky =
        new EventBackbone() {
          @Override
          public PublishOutcome publish(OutboxEnvelope envelope) {
            throw new IllegalStateException("transient backbone outage");
          }
        };
    OutboxRelay flakyRelay = new OutboxRelay(store, flaky, sourceTxManager);
    RelayResult result = flakyRelay.drainOnce(10);
    assertThat(result.failed()).isEqualTo(1);

    OutboxRecord row = store.find(a.eventId()).orElseThrow();
    assertThat(row.attemptCount()).isEqualTo(1);
    assertThat(pending()).isEqualTo(1);

    // Recovery: a healthy relay drains it with the SAME event id.
    RelayResult recovered = relay.drainOnce(10);
    assertThat(recovered.published() + recovered.alreadyPresent()).isEqualTo(1);
    assertThat(backbone.contains(a.eventId())).isTrue();
  }

  @Test
  void crashAfterPublishBeforeMarkRecoversAsAlreadyPresent() {
    OutboxEnvelope a = canary("agg-a");
    appendInSameTxAsState("a", a, false);

    // Simulate a crash: publish directly to the backbone but never mark the source row.
    assertThat(backbone.publish(a)).isEqualTo(EventBackbone.PublishOutcome.PUBLISHED);
    assertThat(pending()).isEqualTo(1);

    RelayResult result = relay.drainOnce(10);
    assertThat(result.alreadyPresent()).isEqualTo(1);
    assertThat(result.published()).isZero();
    assertThat(pending()).isZero();
    assertThat(backbone.count()).isEqualTo(1L);
  }

  @Test
  void conflictingSameEventIdContentFailsClosed() {
    OutboxEnvelope original = canary("agg-a");
    appendInSameTxAsState("a", original, false);
    // Publish a DIFFERENT envelope under the SAME event id straight to the backbone.
    OutboxEnvelope impostor =
        new OutboxEnvelope(
            original.eventId(), original.type(), original.contractVersion(), original.occurredAt(),
            original.producer(), original.correlationId(), original.causationId(), original.aggregateType(),
            original.aggregateId(), null, null, null, Map.of("marker", "TAMPERED"));
    backbone.publish(impostor);

    RelayResult result = relay.drainOnce(10);
    assertThat(result.failed()).isEqualTo(1);
    assertThat(store.find(original.eventId()).orElseThrow().attemptCount()).isEqualTo(1);
    assertThat(pending()).isEqualTo(1); // never marked processed
  }

  @Test
  void lagIsObservableAndPruningIsSeparate() {
    OutboxEnvelope a = canary("agg-a");
    OutboxEnvelope b = canary("agg-b");
    appendInSameTxAsState("a", a, false);
    appendInSameTxAsState("b", b, false);

    OutboxStore.Lag before = store.lag();
    assertThat(before.pendingCount()).isEqualTo(2);
    assertThat(before.oldestUnprocessedAt()).isNotNull();

    relay.drainOnce(10);
    assertThat(store.lag().pendingCount()).isZero();

    // Pruning only removes PROCESSED rows, and only when explicitly asked.
    int pruned = store.prune(java.time.Instant.now().plusSeconds(60), 100);
    assertThat(pruned).isEqualTo(2);
    assertThat(sourceJdbc.sql("SELECT count(*)::int FROM platform_outbox").query(Integer.class).single()).isZero();
  }

  @Test
  void runnerStopPerformsAGracefulDrainAndReleasesResources() throws InterruptedException {
    for (int i = 0; i < 6; i++) {
      appendInSameTxAsState("e" + i, canary("agg-" + i), false);
    }
    List<RelayResult> batches = new ArrayList<>();
    RelayRunner runner = new RelayRunner(relay, log, 2, 20, 50);
    runner.setOnBatch(batches::add);
    runner.start();
    for (int i = 0; i < 50 && backbone.count() < 6; i++) {
      Thread.sleep(50);
    }
    runner.stop();

    assertThat(runner.isRunning()).isFalse();
    assertThat(backbone.count()).isEqualTo(6L);
    assertThat(pending()).isZero();
    // Idle pool -> active connections drop back to zero after the runner stops.
    Thread.sleep(200);
    assertThat(sourceDs.getHikariPoolMXBean().getActiveConnections()).isZero();
  }

  private int pending() {
    return sourceJdbc.sql("SELECT count(*)::int FROM platform_outbox WHERE processed_at IS NULL")
        .query(Integer.class).single();
  }
}
