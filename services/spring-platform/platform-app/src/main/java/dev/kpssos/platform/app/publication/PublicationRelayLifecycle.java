package dev.kpssos.platform.app.publication;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.RelayResult;
import dev.kpssos.platform.foundation.outbox.RelayRunner;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.metrics.LongCounter;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.context.SmartLifecycle;

/**
 * Runs the Knowledge Engine and Question Bank publication relays (Wave 6 W6-R; WAVE6_EXECUTION_BRIEF §1 C4, §4 W6-R):
 * one {@link RelayRunner} per relay, each on its own named daemon thread ({@code kpss-outbox-relay-knowledge-engine},
 * {@code kpss-outbox-relay-question-bank}), started when the context refreshes and drained when it closes.
 *
 * <p>The relays themselves are the context modules' EXISTING {@link OutboxRelay} beans (bounded claim, publish before
 * mark, at-least-once; the backbone dedupes by {@code event_id}); this class only drives them. {@link #stop()} is a
 * BOUNDED drain: both runners are asked to stop at once (each finishes its in-flight bounded batch and exits) and the
 * whole stop waits at most {@link #stopBound()}.
 *
 * <p>Per drain pass it records a counter metric and, for every non-empty pass, one structured log line ({@code
 * publication.relay.batch}). Both carry only the bounded relay label and outcome counts — never an event id, aggregate
 * id or any other business identifier. The foundation {@link RelayRunner} additionally logs its own unlabelled line for
 * a non-empty pass ({@code relay.batch_drained} / {@code relay.batch_partial_failure} / {@code
 * relay.batch_cut_on_timeout}); that duplication is accepted and known (R1): the runner's line is told apart by its
 * thread name, and {@code publication.relay.batch} is the one to query by relay.
 *
 * <p>{@link #stop()} reports {@code joined=true} only when every relay WORKER thread has ended ({@link
 * RelayRunner#isWorkerAlive()}), not merely when the runners' own bounded stop calls returned.
 */
public final class PublicationRelayLifecycle implements SmartLifecycle {

  /** Bounded relay label of the Knowledge Engine relay (metric / log value). */
  public static final String KNOWLEDGE_ENGINE = "knowledge_engine";

  /** Bounded relay label of the Question Bank relay (metric / log value). */
  public static final String QUESTION_BANK = "question_bank";

  /** Every relay thread name starts with this prefix (the foundation runner's default name plus a suffix). */
  public static final String THREAD_PREFIX = RelayRunner.DEFAULT_THREAD_NAME + "-";

  static final String METRIC_EVENTS = "publication.relay.events";
  static final String METRIC_BATCHES = "publication.relay.batches";

  private static final AttributeKey<String> RELAY = AttributeKey.stringKey("relay");
  private static final AttributeKey<String> OUTCOME = AttributeKey.stringKey("outcome");
  private static final AttributeKey<String> RESULT = AttributeKey.stringKey("result");

  /** Cumulative counts of one relay since this lifecycle was built. */
  public record Totals(long batches, long claimed, long published, long alreadyPresent, long failed) {}

  private final List<Driven> relays;
  private final StructuredLogger log;
  private final Duration stopBound;
  private final LongCounter events;
  private final LongCounter batches;
  private volatile boolean running;

  /**
   * @param relaysByLabel the relays to drive, keyed by their bounded label ({@link #KNOWLEDGE_ENGINE}, {@link
   *     #QUESTION_BANK}), in start order
   * @param batchSize the bounded claim size of one drain pass
   * @param stopBound the most {@link #stop()} waits for both relay threads to finish
   */
  public PublicationRelayLifecycle(
      Map<String, OutboxRelay> relaysByLabel,
      StructuredLogger log,
      OpenTelemetry openTelemetry,
      int batchSize,
      Duration stopBound) {
    this(relaysByLabel, log, openTelemetry, batchSize, stopBound, RelayRunner.DEFAULT_STOP_JOIN);
  }

  /**
   * As the public constructor, with the bound each {@link RelayRunner#stop()} joins its worker for (production: {@link
   * RelayRunner#DEFAULT_STOP_JOIN}). Package-private so a test can make a runner's own stop return while its worker is
   * still alive, inside {@code stopBound}.
   */
  PublicationRelayLifecycle(
      Map<String, OutboxRelay> relaysByLabel,
      StructuredLogger log,
      OpenTelemetry openTelemetry,
      int batchSize,
      Duration stopBound,
      Duration runnerStopJoin) {
    Objects.requireNonNull(relaysByLabel, "relaysByLabel");
    if (relaysByLabel.isEmpty()) {
      throw new IllegalArgumentException("at least one publication relay is required");
    }
    if (batchSize < 1) {
      throw new IllegalArgumentException("relay batch size must be >= 1");
    }
    this.log = Objects.requireNonNull(log, "log");
    this.stopBound = Objects.requireNonNull(stopBound, "stopBound");
    var meter = openTelemetry.getMeter("dev.kpssos.platform.app.publication");
    this.events =
        meter.counterBuilder(METRIC_EVENTS).setDescription("Publication relay outbox events, by relay and bounded outcome").build();
    this.batches =
        meter.counterBuilder(METRIC_BATCHES).setDescription("Publication relay drain passes, by relay and bounded result").build();
    List<Driven> driven = new ArrayList<>();
    for (Map.Entry<String, OutboxRelay> entry : new LinkedHashMap<>(relaysByLabel).entrySet()) {
      String label = entry.getKey();
      OutboxRelay relay = Objects.requireNonNull(entry.getValue(), () -> "relay " + label);
      RelayRunner runner = new RelayRunner(relay, log, batchSize, 250, 500, threadName(label), runnerStopJoin);
      Driven d = new Driven(label, runner);
      runner.setOnBatch(result -> d.record(result));
      driven.add(d);
    }
    this.relays = List.copyOf(driven);
  }

  /** The worker thread name of a relay label ({@code knowledge_engine} → {@code kpss-outbox-relay-knowledge-engine}). */
  public static String threadName(String label) {
    return THREAD_PREFIX + label.replace('_', '-');
  }

  @Override
  public synchronized void start() {
    if (running) {
      return;
    }
    for (Driven d : relays) {
      d.runner.start();
    }
    running = true;
    log.info(
        "publication.relay.started",
        "publication relays started",
        Map.of("relays", labels(), "threads", relays.stream().map(d -> d.runner.threadName()).toList()));
  }

  /**
   * Bounded graceful drain: every runner is asked to stop at the same time (each finishes its in-flight bounded batch,
   * then its thread exits), and this call returns after both threads ended or {@link #stopBound()} elapsed.
   */
  @Override
  public synchronized void stop() {
    if (!running) {
      return;
    }
    running = false;
    long started = System.nanoTime();
    List<Thread> stoppers = new ArrayList<>();
    for (Driven d : relays) {
      Thread stopper = new Thread(d.runner::stop, d.runner.threadName() + "-stop");
      stopper.setDaemon(true);
      stopper.start();
      stoppers.add(stopper);
    }
    long deadline = started + stopBound.toNanos();
    boolean joined = true;
    for (Thread stopper : stoppers) {
      long remainingMs = Math.max(0, (deadline - System.nanoTime()) / 1_000_000);
      try {
        stopper.join(Math.max(1, remainingMs));
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
      joined &= !stopper.isAlive();
    }
    // A runner's stop() returns after its own bounded join even when its worker has not ended (e.g. a publish blocked on
    // a backbone socket), so "joined" is decided by the WORKER threads themselves, not by the stopper threads.
    List<String> stillAlive = new ArrayList<>();
    for (Driven d : relays) {
      if (d.runner.isWorkerAlive()) {
        stillAlive.add(d.label);
      }
    }
    joined &= stillAlive.isEmpty();
    long elapsedMs = (System.nanoTime() - started) / 1_000_000;
    Map<String, Object> fields =
        Map.of("relays", labels(), "joined", joined, "elapsed_ms", elapsedMs, "still_alive", List.copyOf(stillAlive));
    if (joined) {
      log.info("publication.relay.stopped", "publication relays drained and stopped", fields);
    } else {
      log.warn("publication.relay.stop_bound_exceeded", "a publication relay did not stop within its bound", fields);
    }
  }

  @Override
  public boolean isRunning() {
    return running;
  }

  /** The most {@link #stop()} waits for the relay threads. */
  public Duration stopBound() {
    return stopBound;
  }

  /** The driven relay labels, in start order. */
  public List<String> labels() {
    return relays.stream().map(d -> d.label).toList();
  }

  /** The worker thread names, in start order. */
  public List<String> threadNames() {
    return relays.stream().map(d -> d.runner.threadName()).toList();
  }

  /** Cumulative counts of one relay; unknown label → {@link IllegalArgumentException}. */
  public Totals totals(String label) {
    for (Driven d : relays) {
      if (d.label.equals(label)) {
        return d.totals();
      }
    }
    throw new IllegalArgumentException("unknown publication relay: " + label);
  }

  private final class Driven {
    final String label;
    final RelayRunner runner;
    final AtomicLong batchCount = new AtomicLong();
    final AtomicLong claimed = new AtomicLong();
    final AtomicLong published = new AtomicLong();
    final AtomicLong alreadyPresent = new AtomicLong();
    final AtomicLong failed = new AtomicLong();

    Driven(String label, RelayRunner runner) {
      this.label = label;
      this.runner = runner;
    }

    Totals totals() {
      return new Totals(batchCount.get(), claimed.get(), published.get(), alreadyPresent.get(), failed.get());
    }

    void record(RelayResult result) {
      batchCount.incrementAndGet();
      claimed.addAndGet(result.claimed());
      published.addAndGet(result.published());
      alreadyPresent.addAndGet(result.alreadyPresent());
      failed.addAndGet(result.failed());

      String outcome = resultLabel(result);
      batches.add(1, Attributes.of(RELAY, label, RESULT, outcome));
      count("published", result.published());
      count("already_present", result.alreadyPresent());
      count("failed", result.failed());
      if (result.claimed() == 0) {
        return;
      }
      Map<String, Object> fields = new LinkedHashMap<>();
      fields.put("relay", label);
      fields.put("result", outcome);
      fields.put("claimed", result.claimed());
      fields.put("published", result.published());
      fields.put("already_present", result.alreadyPresent());
      fields.put("failed", result.failed());
      if (result.failed() > 0 || result.timedOut() || result.aborted()) {
        log.warn("publication.relay.batch", null, fields);
      } else {
        log.info("publication.relay.batch", null, fields);
      }
    }

    private void count(String outcome, int n) {
      if (n > 0) {
        events.add(n, Attributes.of(RELAY, label, OUTCOME, outcome));
      }
    }
  }

  private static String resultLabel(RelayResult result) {
    if (result.aborted()) {
      return "aborted";
    }
    if (result.timedOut()) {
      return "timed_out";
    }
    if (result.failed() > 0) {
      return "partial_failure";
    }
    return result.claimed() == 0 ? "empty" : "drained";
  }
}
