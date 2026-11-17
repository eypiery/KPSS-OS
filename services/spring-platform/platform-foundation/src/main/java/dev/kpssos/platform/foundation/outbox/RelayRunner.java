package dev.kpssos.platform.foundation.outbox;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import java.time.Duration;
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

  /** The worker thread name of the original constructors (unchanged since W1). */
  public static final String DEFAULT_THREAD_NAME = "kpss-outbox-relay";

  /**
   * How long {@link #stop()} joins the worker by default (unchanged since W1): a publish blocked at the socket may only
   * unblock when the backbone's own finite statement/lock/socket bound fires, so the graceful drain gets time to reach it.
   */
  public static final Duration DEFAULT_STOP_JOIN = Duration.ofSeconds(30);

  private final OutboxRelay relay;
  private final StructuredLogger log;
  private final int batchSize;
  private final long idleSleepMs;
  private final long failureSleepMs;
  private final String threadName;
  private final long stopJoinMs;
  private final AtomicBoolean running = new AtomicBoolean(false);
  private volatile Thread worker;
  /** The most recently started worker; kept after {@link #stop()} so {@link #isWorkerAlive()} can report on it. */
  private volatile Thread lastWorker;
  private volatile Consumer<RelayResult> onBatch = result -> {};

  public RelayRunner(OutboxRelay relay, StructuredLogger log, int batchSize) {
    this(relay, log, batchSize, 250, 500);
  }

  public RelayRunner(
      OutboxRelay relay, StructuredLogger log, int batchSize, long idleSleepMs, long failureSleepMs) {
    this(relay, log, batchSize, idleSleepMs, failureSleepMs, DEFAULT_THREAD_NAME);
  }

  /**
   * W6-R (WAVE6_EXECUTION_BRIEF §4 W6-R): the same loop on a worker thread with its OWN name, so several relays in one
   * process (e.g. {@code kpss-outbox-relay-knowledge-engine}, {@code kpss-outbox-relay-question-bank}) are told apart in
   * thread dumps and logs. Additive: the original constructors keep {@value #DEFAULT_THREAD_NAME}.
   */
  public RelayRunner(
      OutboxRelay relay,
      StructuredLogger log,
      int batchSize,
      long idleSleepMs,
      long failureSleepMs,
      String threadName) {
    this(relay, log, batchSize, idleSleepMs, failureSleepMs, threadName, DEFAULT_STOP_JOIN);
  }

  /**
   * W6-R-fix (additive): as the thread-name constructor, with the bound {@link #stop()} joins the worker for instead of
   * {@link #DEFAULT_STOP_JOIN}. {@code stop()} returns after this bound even when the worker has not ended; {@link
   * #isWorkerAlive()} then reports {@code true}.
   */
  public RelayRunner(
      OutboxRelay relay,
      StructuredLogger log,
      int batchSize,
      long idleSleepMs,
      long failureSleepMs,
      String threadName,
      Duration stopJoin) {
    if (threadName == null || threadName.isBlank()) {
      throw new IllegalArgumentException("relay runner thread name must be non-blank");
    }
    if (stopJoin == null || stopJoin.isNegative() || stopJoin.isZero()) {
      throw new IllegalArgumentException("relay runner stop join bound must be positive");
    }
    this.relay = relay;
    this.log = log;
    this.batchSize = batchSize;
    this.idleSleepMs = idleSleepMs;
    this.failureSleepMs = failureSleepMs;
    this.threadName = threadName;
    this.stopJoinMs = Math.max(1, stopJoin.toMillis());
  }

  /** The name the worker thread runs under. */
  public String threadName() {
    return threadName;
  }

  /** The bound {@link #stop()} joins the worker for. */
  public Duration stopJoin() {
    return Duration.ofMillis(stopJoinMs);
  }

  public void setOnBatch(Consumer<RelayResult> onBatch) {
    this.onBatch = onBatch != null ? onBatch : result -> {};
  }

  public synchronized void start() {
    if (running.getAndSet(true)) {
      return;
    }
    relay.resetStop();
    worker = new Thread(this::loop, threadName);
    worker.setDaemon(true);
    lastWorker = worker;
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
        current.join(stopJoinMs);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }
    worker = null;
  }

  public boolean isRunning() {
    return running.get();
  }

  /**
   * W6-R (additive): whether the most recently started worker thread is still alive. {@link #stop()} returns after its
   * bounded join even when the worker has not ended (e.g. a publish blocked on a backbone socket), so a caller that must
   * know the thread really ended checks this after {@code stop()}. {@code false} before the first {@link #start()}.
   */
  public boolean isWorkerAlive() {
    Thread last = lastWorker;
    return last != null && last.isAlive();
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
