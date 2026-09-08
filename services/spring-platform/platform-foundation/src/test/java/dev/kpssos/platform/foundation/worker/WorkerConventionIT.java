package dev.kpssos.platform.foundation.worker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.testsupport.PlatformSchema;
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

/** Real PostgreSQL 17 — the smallest durable-worker convention (§M9.4) + completion generation provenance (§M9.6 R1). */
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
    PlatformSchema.apply(ds); // the REAL committed schema (V001 + V002 provenance columns)
    jdbc = JdbcClient.create(ds);
    jdbc.sql("CREATE TABLE handler_effects (work_id UUID PRIMARY KEY, runs INT NOT NULL DEFAULT 1)").update();
    queue = new PostgresWorkQueue(ds, mapper);
  }

  @AfterEach
  void tearDown() {
    ds.close();
    PostgresSupport.dropDatabaseIfExists(dbName);
  }

  // ---- baseline conventions -------------------------------------------------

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
            Map.of("slow", ctx -> {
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
    long claimable =
        jdbc.sql("SELECT count(*)::bigint FROM platform_work_queue WHERE state IN ('PENDING','RETRY_WAIT','LEASED')")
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

    drainOnceWith(Map.of("idem", handler));
    jdbc.sql("UPDATE platform_work_queue SET state='PENDING', lease_token=NULL, lease_owner=NULL, lease_expires_at=NULL,"
            + " completed_by_token=NULL, completed_by_owner=NULL WHERE work_id=?::uuid")
        .param(workId).update();
    drainOnceWith(Map.of("idem", handler));

    assertThat(jdbc.sql("SELECT count(*)::int FROM handler_effects").query(Integer.class).single()).isEqualTo(1);
    assertThat(jdbc.sql("SELECT runs FROM handler_effects").query(Integer.class).single()).isEqualTo(2);
  }

  @Test
  void exhaustedAttemptsDeadLetterAndAreQueryable() {
    queue.enqueue(new EnqueueInput("poison", Map.of("bad", true), "v1", 2, null, null));
    WorkHandler alwaysFails =
        ctx -> {
          throw new IllegalStateException("poison payload");
        };
    drainOnceWith(Map.of("poison", alwaysFails));
    jdbc.sql("UPDATE platform_work_queue SET available_at = now() - interval '1 minute' WHERE state='RETRY_WAIT'").update();
    drainOnceWith(Map.of("poison", alwaysFails));

    List<WorkModel.WorkSnapshot> dead = queue.listDeadLetters(10);
    assertThat(dead).hasSize(1);
    assertThat(dead.get(0).state()).isEqualTo(WorkState.DEAD_LETTER);
    assertThat(dead.get(0).lastError()).contains("poison payload");
  }

  @Test
  void unknownWorkTypeTakesTheDurableFailurePathNeverDropped() {
    queue.enqueue(new EnqueueInput("no-handler", Map.of(), "v1", 2, null, null));
    drainOnceWith(Map.of());
    String state = jdbc.sql("SELECT state FROM platform_work_queue LIMIT 1").query(String.class).single();
    assertThat(state).isIn("RETRY_WAIT", "DEAD_LETTER");
  }

  @Test
  void enqueueDedupeIsSemanticAndFailsClosedOnDivergentIntent() {
    EnqueueInput a = new EnqueueInput("dedupe", Map.of("x", 1), "v1", null, null, "same-key");
    String firstId = queue.enqueue(a).workId();
    WorkModel.EnqueueResult again = queue.enqueue(a);
    assertThat(again.workId()).isEqualTo(firstId);
    assertThat(again.deduplicated()).isTrue();

    assertThatThrownBy(() -> queue.enqueue(new EnqueueInput("dedupe", Map.of("x", 2), "v1", null, null, "same-key")))
        .isInstanceOf(WorkIdempotencyConflictException.class);
    assertThatThrownBy(() -> queue.enqueue(new EnqueueInput("dedupe", Map.of("x", 1), "v2", null, null, "same-key")))
        .isInstanceOf(WorkIdempotencyConflictException.class);
  }

  // ---- R1C — completion generation provenance ----------------------------

  /** R1C #1 — the SAME worker completes then repeats the ACK -> idempotent success. */
  @Test
  void sameGenerationDuplicateAckIsIdempotent() {
    String workId = queue.enqueue(EnqueueInput.of("canary", Map.of())).workId();
    WorkClaim claim = queue.claim("worker-1", 1, 30_000).get(0);

    assertThat(queue.complete(workId, claim.leaseToken(), "worker-1").idempotent()).isFalse();
    // response lost; same generation retries the ACK
    assertThat(queue.complete(workId, claim.leaseToken(), "worker-1").idempotent()).isTrue();
  }

  /** R1C #2 — A expires, B reclaims, B completes, stale A completion -> rejected. */
  @Test
  void staleGenerationCompletedByAnotherWorkerIsRejected() {
    String workId = queue.enqueue(EnqueueInput.of("canary", Map.of())).workId();
    WorkClaim a = queue.claim("worker-a", 1, 30_000).get(0);

    jdbc.sql("UPDATE platform_work_queue SET lease_expires_at = now() - interval '1 minute' WHERE work_id=?::uuid")
        .param(workId).update();
    WorkClaim b = queue.claim("worker-b", 1, 30_000).get(0);
    assertThat(b.leaseToken()).isNotEqualTo(a.leaseToken());

    assertThat(queue.complete(workId, b.leaseToken(), "worker-b").idempotent()).isFalse();

    // Stale worker A now tries to ACK its long-lost lease.
    assertThatThrownBy(() -> queue.complete(workId, a.leaseToken(), "worker-a"))
        .isInstanceOf(WorkStateException.class)
        .hasMessageContaining("fail closed");
  }

  /** R1C #3 — same textual owner but a different lease token -> the old token is rejected. */
  @Test
  void sameOwnerDifferentTokenIsRejected() {
    String workId = queue.enqueue(EnqueueInput.of("canary", Map.of())).workId();
    WorkClaim first = queue.claim("worker-x", 1, 30_000).get(0);
    jdbc.sql("UPDATE platform_work_queue SET lease_expires_at = now() - interval '1 minute' WHERE work_id=?::uuid")
        .param(workId).update();
    WorkClaim second = queue.claim("worker-x", 1, 30_000).get(0); // SAME owner, new token
    assertThat(second.leaseToken()).isNotEqualTo(first.leaseToken());

    queue.complete(workId, second.leaseToken(), "worker-x");
    assertThatThrownBy(() -> queue.complete(workId, first.leaseToken(), "worker-x"))
        .isInstanceOf(WorkStateException.class);
  }

  /** R1C #4 — a legacy COMPLETED row with NULL completion provenance -> duplicate completion fails closed. */
  @Test
  void legacyCompletedRowWithoutProvenanceFailsClosed() {
    String workId = UUID.randomUUID().toString();
    String legacyToken = UUID.randomUUID().toString();
    jdbc.sql(
            "INSERT INTO platform_work_queue (work_id, work_type, payload, state, completed_at)"
                + " VALUES (?::uuid, 'legacy', '{}'::jsonb, 'COMPLETED', now())")
        .param(workId)
        .update();

    assertThatThrownBy(() -> queue.complete(workId, legacyToken, "any-owner"))
        .isInstanceOf(WorkStateException.class)
        .hasMessageContaining("fail closed");
  }

  /** R1C #5 — a successful completion stores the correct completing generation. */
  @Test
  void successfulCompletionStoresProvenance() {
    String workId = queue.enqueue(EnqueueInput.of("canary", Map.of())).workId();
    WorkClaim claim = queue.claim("worker-1", 1, 30_000).get(0);
    queue.complete(workId, claim.leaseToken(), "worker-1");

    Map<String, Object> row =
        jdbc.sql("SELECT completed_by_token::text AS t, completed_by_owner AS o, lease_token, lease_owner"
                + " FROM platform_work_queue WHERE work_id=?::uuid")
            .param(workId)
            .query()
            .singleRow();
    assertThat(row.get("t")).isEqualTo(claim.leaseToken());
    assertThat(row.get("o")).isEqualTo("worker-1");
    // active lease fields are cleared
    assertThat(row.get("lease_token")).isNull();
    assertThat(row.get("lease_owner")).isNull();
  }

  /** R1C #6 — renew / fail remain fenced for a stale generation. */
  @Test
  void staleLeaseTokenIsFencedOnRenewCompleteAndFail() {
    String workId = queue.enqueue(EnqueueInput.of("canary", Map.of())).workId();
    WorkClaim first = queue.claim("worker-1", 1, 30_000).get(0);

    jdbc.sql("UPDATE platform_work_queue SET lease_expires_at = now() - interval '1 minute' WHERE work_id=?::uuid")
        .param(workId).update();
    WorkClaim second = queue.claim("worker-2", 1, 30_000).get(0);
    assertThat(second.leaseToken()).isNotEqualTo(first.leaseToken());

    assertThatThrownBy(() -> queue.renewLease(workId, first.leaseToken(), "worker-1", 30_000))
        .isInstanceOf(WorkStateException.class);
    assertThatThrownBy(() -> queue.fail(workId, first.leaseToken(), "worker-1", "x"))
        .isInstanceOf(WorkStateException.class);
    assertThatThrownBy(() -> queue.complete(workId, first.leaseToken(), "worker-1"))
        .isInstanceOf(WorkStateException.class);

    assertThat(queue.complete(workId, second.leaseToken(), "worker-2").idempotent()).isFalse();
  }

  // ---- R5 — durable error redaction -------------------------------------

  @Test
  void durableWorkerErrorRedactsSecretMarkers() {
    queue.enqueue(new EnqueueInput("leaky", Map.of(), "v1", 2, null, null));
    String secretMessage =
        "connect failed postgresql://svc:pg-pw-marker@db:5432/x"
            + " Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.sig-marker"
            + " x-service-auth: pair-secret-marker password=hunter2-marker";
    drainOnceWith(Map.of("leaky", ctx -> {
      throw new IllegalStateException(secretMessage);
    }));

    String stored =
        jdbc.sql("SELECT last_error FROM platform_work_queue LIMIT 1").query(String.class).single();
    assertThat(stored).doesNotContain("pg-pw-marker");
    assertThat(stored).doesNotContain("pair-secret-marker");
    assertThat(stored).doesNotContain("hunter2-marker");
    assertThat(stored).doesNotContain("sig-marker");
    assertThat(stored).doesNotContain("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0");
  }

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
