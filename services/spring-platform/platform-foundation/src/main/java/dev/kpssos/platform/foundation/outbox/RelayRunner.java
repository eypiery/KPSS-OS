package dev.kpssos.platform.foundation.outbox;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/**
 * Continuous relay loop on a dedicated thread — the HTTP process never spins one up
 * implicitly (§M9.3 "dedicated worker responsibility"). One in-flight bounded batch at a
 * time; bounded idle / failure sleeps; {@link #stop()} performs a graceful drain
 * (finish the in-flight batch, then exit) and releases DB resources.
 */
public class RelayRunner {

  private final OutboxRelay relay;
  private final StructuredLogger log;
  private final int batchSize;
  private final long idleSleepMs;
  private final long failureSleepMs;
  private final AtomicBoolean running = new AtomicBoolean(false);
  private volatile Thread worker;
  private volatile Consumer<RelayResult> onBatch = result -> {};

  public RelayRunner(OutboxRelay relay, StructuredLogger log, int batchSize) {
    this(relay, log, batchSize, 250, 500);
  }

  public RelayRunner(
      OutboxRelay relay, StructuredLogger log, int batchSize, long idleSleepMs, long failureSleepMs) {
    this.relay = relay;
    this.log = log;
    this.batchSize = batchSize;
    this.idleSleepMs = idleSleepMs;
    this.failureSleepMs = failureSleepMs;
  }

  public void setOnBatch(Consumer<RelayResult> onBatch) {
    this.onBatch = onBatch != null ? onBatch : result -> {};
  }

  public synchronized void start() {
    if (running.getAndSet(true)) {
      return;
    }
    relay.resetStop();
    worker = new Thread(this::loop, "kpss-outbox-relay");
    worker.setDaemon(true);
    worker.start();
  }

  /** Graceful drain: stop claiming new work, let the in-flight batch finish, join. */
  public synchronized void stop() {
    if (!running.get()) {
      return;
    }
    relay.requestStop();
    running.set(false);
    Thread current = worker;
    if (current != null) {
      current.interrupt();
      try {
        // A publish blocked at the socket may only unblock when the backbone's own finite
        // statement/lock/socket bound fires; give the graceful drain time to reach it.
        current.join(30_000);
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
    while (running.get() && !relay.isStopRequested()) {
      RelayResult result;
      try {
        result = relay.drainOnce(batchSize);
      } catch (RuntimeException drainError) {
        log.error("relay.drain_error", "relay drain failed", drainError, Map.of());
        sleep(failureSleepMs);
        continue;
      }
      onBatch.accept(result);
      if (result.aborted()) {
        break; // graceful shutdown — stop promptly (rows already marked stay committed)
      }
      if (result.timedOut()) {
        // The batch was cut on a relay-owned backbone timeout — the untouched suffix is
        // retryable; back off before the next pass so a hung backbone is not hammered.
        log.warn(
            "relay.batch_cut_on_timeout",
            null,
            Map.of("claimed", result.claimed(), "published", result.published(), "failed", result.failed()));
        sleep(failureSleepMs);
      } else if (result.failed() > 0) {
        log.warn("relay.batch_partial_failure", null, Map.of("claimed", result.claimed(), "failed", result.failed()));
        sleep(failureSleepMs);
      } else if (result.claimed() == 0) {
        sleep(idleSleepMs);
      } else {
        log.info(
            "relay.batch_drained",
            null,
            Map.of("claimed", result.claimed(), "published", result.published(), "already_present", result.alreadyPresent()));
      }
    }
  }

  private void sleep(long ms) {
    try {
      Thread.sleep(ms);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}
