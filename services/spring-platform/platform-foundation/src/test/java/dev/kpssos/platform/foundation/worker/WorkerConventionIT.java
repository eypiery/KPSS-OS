package dev.kpssos.platform.foundation.worker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import dev.kpssos.platform.foundation.worker.WorkModel.EnqueueInput;
import dev.kpssos.platform.foundation.worker.WorkModel.WorkClaim;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Real PostgreSQL 17 — the smallest durable-worker convention (§M9.4). */
class WorkerConventionIT {

  private String dbName;
  private HikariDataSource ds;
  private JdbcClient jdbc;
  private PostgresWorkQueue queue;
  private final ObjectMapper mapper = new ObjectMapper();

  @BeforeEach
  void setUp() {
    dbName = "wq_" + Long.toHexString(System.nanoTime());
    ds = PostgresSupport.dataSource(PostgresSupport.createDatabase(dbName),
        PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    jdbc = JdbcClient.create(ds);
    jdbc.sql(
        """
        CREATE TABLE platform_work_queue (
          work_id UUID PRIMARY KEY, work_type TEXT NOT NULL, work_version TEXT NOT NULL DEFAULT 'v1',
          payload JSONB NOT NULL, state TEXT NOT NULL DEFAULT 'PENDING', attempt_count INT NOT NULL DEFAULT 0,
          max_attempts INT NOT NULL DEFAULT 5, available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          lease_owner TEXT, lease_token UUID, lease_expires_at TIMESTAMPTZ, last_error TEXT, dedupe_key TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          completed_at TIMESTAMPTZ, dead_lettered_at TIMESTAMPTZ)
        """).update();
    jdbc.sql("CREATE UNIQUE INDEX uq_wq_dedupe ON platform_work_queue (work_type, dedupe_key) WHERE dedupe_key IS NOT NULL").update();
    jdbc.sql("CREATE TABLE handler_effects (work_id UUID PRIMARY KEY, runs INT NOT NULL DEFAULT 1)").update();
    queue = new PostgresWorkQueue(ds, mapper);
  }

  @AfterEach
  void tearDown() {
    ds.close();
    PostgresSupport.dropDatabaseIfExists(dbName);
  }

  @Test
  void leaseIsAcquiredWithAFencingToken() {
    queue.enqueue(EnqueueInput.of("canary", Map.of("n", 1)));
    List<WorkClaim> claims = queue.claim("worker-1", 5, 30_000);
    assertThat(claims).hasSize(1);
    WorkClaim claim = claims.get(0);
    assertThat(claim.leaseToken()).isNotBlank();
    assertThat(claim.attempt()).isEqualTo(1);
    assertThat(queue.inspect(claim.workId()).orElseThrow().state()).isEqualTo(WorkState.LEASED);
  }

  @Test
  void handlerRunsOutsideTheClaimTransaction() throws Exception {
    queue.enqueue(EnqueueInput.of("canary", Map.of("n", 1)));
    AtomicInteger observedLockable = new AtomicInteger(-1);

    WorkerRunner runner =
        new WorkerRunner(
            queue,
            Map.of(
                "canary",
                ctx -> {
                  // A SEPARATE connection can read the leased row WITHOUT blocking — proof
                  // the claim transaction already committed before the handler started.
                  try (java.sql.Connection probe =
                          java.sql.DriverManager.getConnection(
                              ds.getJdbcUrl(), PostgresSupport.adminUser(), PostgresSupport.adminPassword());
                      java.sql.PreparedStatement ps =
                          probe.prepareStatement(
                              "SELECT state FROM platform_work_queue WHERE work_id = ?::uuid FOR UPDATE NOWAIT")) {
                    ps.setString(1, ctx.workId());
                    try (java.sql.ResultSet rs = ps.executeQuery()) {
                      observedLockable.set(rs.next() && "LEASED".equals(rs.getString(1)) ? 1 : 0);
                    }
                  }
                }),
            TestLoggers.noop(),
            "worker-1",
            5,
            30_000);
    runner.start();
    for (int i = 0; i < 60 && observedLockable.get() < 0; i++) {
      Thread.sleep(50);
    }
    runner.stop();
    assertThat(observedLockable.get()).isEqualTo(1);
  }

  @Test
  void gracefulDrainFinishesInFlightAndStopsClaiming() throws Exception {
    for (int i = 0; i < 8; i++) {
      queue.enqueue(EnqueueInput.of("slow", Map.of("i", i)));
    }
    AtomicInteger completed = new AtomicInteger();
    WorkerRunner runner =
        new WorkerRunner(
            queue,
            Map.of(
                "slow",
                ctx -> {
                  Thread.sleep(120);
                  completed.incrementAndGet();
                }),
            TestLoggers.noop(),
            "worker-1",
            2,
            30_000);
    runner.start();
    Thread.sleep(200);
    runner.stop();

    assertThat(runner.isRunning()).isFalse();
    int done = completed.get();
    assertThat(done).isGreaterThan(0).isLessThan(8);
    // The rest are still claimable (lease released / expired), never lost.
    long claimable =
        jdbc.sql("SELECT count(*)::bigint FROM platform_work_queue WHERE state IN ('PENDING','RETRY_WAIT','LEASED') AND state <> 'COMPLETED'")
            .query(Long.class)
            .single();
    assertThat(claimable).isEqualTo(8L - done);
  }

  @Test
  void aReplayedItemIsHandledIdempotently() {
    String workId = queue.enqueue(EnqueueInput.of("idem", Map.of("k", "v"))).workId();
    WorkHandler handler =
        ctx ->
            JdbcClient.create(ds)
                .sql("INSERT INTO handler_effects (work_id) VALUES (?::uuid) ON CONFLICT (work_id) DO UPDATE SET runs = handler_effects.runs + 1")
                .param(ctx.workId())
                .update();

    // Run it, then force a replay (reset to PENDING) and run again — at-least-once.
    drainOnceWith(Map.of("idem", handler));
    jdbc.sql("UPDATE platform_work_queue SET state='PENDING', lease_token=NULL, lease_owner=NULL, lease_expires_at=NULL WHERE work_id=?::uuid")
        .param(workId).update();
    drainOnceWith(Map.of("idem", handler));

    // The idempotent handler ran twice but the business row exists exactly once.
    assertThat(jdbc.sql("SELECT count(*)::int FROM handler_effects").query(Integer.class).single()).isEqualTo(1);
    assertThat(jdbc.sql("SELECT runs FROM handler_effects").query(Integer.class).single()).isEqualTo(2);
  }

  @Test
  void staleLeaseTokenIsFencedOnRenewCompleteAndFail() {
    String workId = queue.enqueue(EnqueueInput.of("canary", Map.of())).workId();
    WorkClaim first = queue.claim("worker-1", 1, 30_000).get(0);

    // Another worker force-reclaims by expiring the lease.
    jdbc.sql("UPDATE platform_work_queue SET lease_expires_at = now() - interval '1 minute' WHERE work_id=?::uuid")
        .param(workId).update();
    WorkClaim second = queue.claim("worker-2", 1, 30_000).get(0);
    assertThat(second.leaseToken()).isNotEqualTo(first.leaseToken());

    assertThatThrownBy(() -> queue.renewLease(workId, first.leaseToken(), "worker-1", 30_000))
        .isInstanceOf(WorkStateException.class);
    assertThatThrownBy(() -> queue.complete(workId, first.leaseToken(), "worker-1"))
        .isInstanceOf(WorkStateException.class);
    assertThatThrownBy(() -> queue.fail(workId, first.leaseToken(), "worker-1", "x"))
        .isInstanceOf(WorkStateException.class);

    // The current lease holder still succeeds.
    assertThat(queue.complete(workId, second.leaseToken(), "worker-2").idempotent()).isFalse();
  }

  @Test
  void exhaustedAttemptsDeadLetterAndAreQueryable() {
    queue.enqueue(new EnqueueInput("poison", Map.of("bad", true), "v1", 2, null, null));
    WorkHandler alwaysFails =
        ctx -> {
          throw new IllegalStateException("poison payload");
        };
    drainOnceWith(Map.of("poison", alwaysFails)); // attempt 1 -> RETRY_WAIT
    jdbc.sql("UPDATE platform_work_queue SET available_at = now() - interval '1 minute' WHERE state='RETRY_WAIT'").update();
    drainOnceWith(Map.of("poison", alwaysFails)); // attempt 2 -> DEAD_LETTER

    List<WorkModel.WorkSnapshot> dead = queue.listDeadLetters(10);
    assertThat(dead).hasSize(1);
    assertThat(dead.get(0).state()).isEqualTo(WorkState.DEAD_LETTER);
    assertThat(dead.get(0).lastError()).contains("poison payload");
  }

  @Test
  void unknownWorkTypeTakesTheDurableFailurePathNeverDropped() {
    queue.enqueue(new EnqueueInput("no-handler", Map.of(), "v1", 2, null, null));
    drainOnceWith(Map.of()); // no handlers registered
    String state = jdbc.sql("SELECT state FROM platform_work_queue LIMIT 1").query(String.class).single();
    assertThat(state).isIn("RETRY_WAIT", "DEAD_LETTER"); // never COMPLETED, never gone
  }

  @Test
  void enqueueDedupeIsSemanticAndFailsClosedOnDivergentIntent() {
    EnqueueInput a = new EnqueueInput("dedupe", Map.of("x", 1), "v1", null, null, "same-key");
    String firstId = queue.enqueue(a).workId();
    // Same key + same version + same payload -> same id, deduplicated.
    WorkModel.EnqueueResult again = queue.enqueue(a);
    assertThat(again.workId()).isEqualTo(firstId);
    assertThat(again.deduplicated()).isTrue();

    // Same key, different payload -> fail closed.
    assertThatThrownBy(
            () -> queue.enqueue(new EnqueueInput("dedupe", Map.of("x", 2), "v1", null, null, "same-key")))
        .isInstanceOf(WorkIdempotencyConflictException.class);
    // Same key, different version -> fail closed.
    assertThatThrownBy(
            () -> queue.enqueue(new EnqueueInput("dedupe", Map.of("x", 1), "v2", null, null, "same-key")))
        .isInstanceOf(WorkIdempotencyConflictException.class);
  }

  /** Minimal one-pass drive of the worker runtime for a deterministic test. */
  private void drainOnceWith(Map<String, WorkHandler> handlers) {
    WorkerRunner runner = new WorkerRunner(queue, handlers, TestLoggers.noop(), "drv-" + UUID.randomUUID(), 10, 5_000);
    runner.start();
    try {
      Thread.sleep(400);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
    runner.stop();
  }
}
