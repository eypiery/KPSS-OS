package dev.kpssos.platform.foundation.worker;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.worker.WorkModel.WorkClaim;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The smallest reusable durable-worker runtime convention (§M9.4 — NOT a second queue
 * product):
 *
 * <ul>
 *   <li><b>handler outside the claim transaction</b> — HARD INVARIANT. This class opens no
 *       DB transaction; {@code queue.claim(...)} owns its own SHORT transaction and the
 *       handler runs after it commits.
 *   <li><b>pre-handler lease preflight</b> — a synchronous {@code renewLease} before the
 *       handler starts, so a batch-claimed item whose lease already expired never executes
 *       a side effect.
 *   <li><b>lease heartbeat</b> — renews while the handler runs; a failed renew cancels the
 *       handler's {@link CancellationToken}.
 *   <li><b>graceful drain</b> — {@link #stop()} stops claiming, lets the in-flight item
 *       finish, and joins; the rest of the batch simply loses its lease.
 *   <li>an unknown work type takes the durable failure path — never dropped, never completed.
 * </ul>
 */
public class WorkerRunner {

  private final WorkQueue queue;
  private final Map<String, WorkHandler> handlers;
  private final StructuredLogger log;
  private final String leaseOwner;
  private final int batchSize;
  private final long leaseMs;
  private final long heartbeatMs;
  private final long idleSleepMs;

  private final AtomicBoolean running = new AtomicBoolean(false);
  private final CancellationToken shutdown = CancellationToken.create();
  private volatile Thread worker;

  public WorkerRunner(
      WorkQueue queue,
      Map<String, WorkHandler> handlers,
      StructuredLogger log,
      String leaseOwner,
      int batchSize,
      long leaseMs) {
    this.queue = queue;
    this.handlers = Map.copyOf(handlers);
    this.log = log;
    this.leaseOwner = leaseOwner;
    this.batchSize = batchSize;
    this.leaseMs = Math.min(Math.max(1_000L, leaseMs), 600_000L);
    this.heartbeatMs = Math.max(250L, this.leaseMs / 3);
    this.idleSleepMs = 200L;
  }

  public synchronized void start() {
    if (running.getAndSet(true)) {
      return;
    }
    worker = new Thread(this::loop, "kpss-worker-" + leaseOwner);
    worker.setDaemon(true);
    worker.start();
  }

  /** Graceful drain (§J24): stop claiming, let the in-flight handler finish, join. */
  public synchronized void stop() {
    if (!running.get()) {
      return;
    }
    running.set(false);
    shutdown.cancel();
    Thread current = worker;
    if (current != null) {
      current.interrupt();
      try {
        current.join(10_000);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }
    worker = null;
  }

  public boolean isRunning() {
    return running.get();
  }

  private void loop() {
    while (running.get() && !shutdown.isCancellationRequested()) {
      java.util.List<WorkClaim> claims;
      try {
        claims = queue.claim(leaseOwner, batchSize, leaseMs);
      } catch (RuntimeException claimError) {
        log.error("worker.claim_error", "work claim failed", claimError, Map.of());
        sleep(idleSleepMs * 5);
        continue;
      }
      if (claims.isEmpty()) {
        sleep(idleSleepMs);
        continue;
      }
      for (WorkClaim claim : claims) {
        if (!running.get() || shutdown.isCancellationRequested()) {
          // graceful drain — leave the rest; their leases expire and another worker replays
          break;
        }
        runOne(claim);
      }
    }
  }

  private void runOne(WorkClaim claim) {
    // Pre-handler lease preflight — the claim may have waited behind an earlier handler.
    try {
      queue.renewLease(claim.workId(), claim.leaseToken(), claim.leaseOwner(), leaseMs);
    } catch (WorkStateException lost) {
      log.warn("worker.preflight_lost_lease", null, Map.of("work_id", claim.workId()));
      return; // handler NEVER starts on a stale claim
    }

    WorkHandler handler = handlers.get(claim.workType());
    if (handler == null) {
      routeUnknownType(claim);
      return;
    }

    CancellationToken leaseLost = CancellationToken.create();
    CancellationToken handlerToken = CancellationToken.any(shutdown, leaseLost);
    ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(r -> {
      Thread t = new Thread(r, "kpss-worker-heartbeat-" + claim.workId());
      t.setDaemon(true);
      return t;
    });
    ScheduledFuture<?> beat =
        heartbeat.scheduleAtFixedRate(
            () -> {
              try {
                queue.renewLease(claim.workId(), claim.leaseToken(), claim.leaseOwner(), leaseMs);
              } catch (RuntimeException renewFailed) {
                leaseLost.cancel();
              }
            },
            heartbeatMs,
            heartbeatMs,
            TimeUnit.MILLISECONDS);

    Exception handlerError = null;
    try {
      handler.handle(
          new WorkContext(
              claim.workId(),
              claim.workType(),
              claim.workVersion(),
              claim.payload(),
              claim.attempt(),
              claim.maxAttempts(),
              handlerToken));
    } catch (Exception e) {
      handlerError = e;
    } finally {
      beat.cancel(false);
      heartbeat.shutdownNow();
    }

    // Worker shutdown mid-handler — do NOT ACK, do NOT record a failure; let the lease
    // expire and another worker replay (at-least-once, §J24).
    if (shutdown.isCancellationRequested()) {
      return;
    }
    if (leaseLost.isCancellationRequested()) {
      log.warn("worker.abandoned_lost_lease", null, Map.of("work_id", claim.workId()));
      return;
    }

    if (handlerError != null) {
      try {
        WorkModel.FailOutcome outcome =
            queue.fail(claim.workId(), claim.leaseToken(), claim.leaseOwner(), safe(handlerError));
        log.warn(
            "worker.failed",
            null,
            Map.of("work_id", claim.workId(), "attempt", outcome.attempt(), "outcome", outcome.outcome().name()));
      } catch (WorkStateException fenced) {
        log.warn("worker.fail_fenced", null, Map.of("work_id", claim.workId()));
      }
      return;
    }

    try {
      WorkModel.CompleteOutcome outcome =
          queue.complete(claim.workId(), claim.leaseToken(), claim.leaseOwner());
      log.info(
          "worker.completed",
          null,
          Map.of("work_id", claim.workId(), "attempt", claim.attempt(), "idempotent", outcome.idempotent()));
    } catch (WorkStateException fenced) {
      log.warn("worker.complete_fenced", null, Map.of("work_id", claim.workId()));
    }
  }

  private void routeUnknownType(WorkClaim claim) {
    log.warn("worker.unknown_type", null, Map.of("work_id", claim.workId(), "work_type", claim.workType()));
    try {
      queue.fail(
          claim.workId(),
          claim.leaseToken(),
          claim.leaseOwner(),
          "no handler registered for work type " + claim.workType());
    } catch (WorkStateException fenced) {
      // fine — a reclaiming worker will route it again
    }
  }

  private static String safe(Exception error) {
    String message = error.getMessage();
    String base = error.getClass().getSimpleName();
    if (message == null) {
      return base;
    }
    String combined = base + ": " + message;
    return combined.length() > 400 ? combined.substring(0, 400) : combined;
  }

  private void sleep(long ms) {
    try {
      Thread.sleep(ms);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}
