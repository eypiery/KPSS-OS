package dev.kpssos.platform.app.publication;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.RelayResult;
import dev.kpssos.platform.foundation.testsupport.TestProperties;
import io.opentelemetry.api.OpenTelemetry;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;

/**
 * W6-R (WAVE6_EXECUTION_BRIEF §4 W6-R): {@link PublicationRelayLifecycle#stop()}'s two outcomes, without a database.
 * The relays' {@code drainOnce} is replaced by stubs so the test observes only the lifecycle's bounded drain:
 *
 * <ul>
 *   <li>both workers end inside the bound → one {@code publication.relay.stopped} line with {@code joined=true};
 *   <li>a worker blocked in its in-flight batch past the bound (it ignores interrupts, like a publish stuck on a backbone
 *       socket) → {@code stop()} still returns at the bound, and one {@code publication.relay.stop_bound_exceeded} line
 *       names that relay in {@code still_alive} with {@code joined=false}.
 * </ul>
 *
 * The real socket-stall path (the backbone's own statement/socket bound firing inside the runner's 30 s join) is not
 * exercised here; it stays with W6-X0/W6-X.
 */
class PublicationRelayLifecycleStopTest {

  /** Never asked for a transaction: the stub relays override {@code drainOnce}. */
  private static final PlatformTransactionManager NO_TX =
      new PlatformTransactionManager() {
        @Override
        public TransactionStatus getTransaction(TransactionDefinition definition) {
          throw new AssertionError("the stub relay never opens a transaction");
        }

        @Override
        public void commit(TransactionStatus status) {
          throw new AssertionError("the stub relay never commits");
        }

        @Override
        public void rollback(TransactionStatus status) {
          throw new AssertionError("the stub relay never rolls back");
        }
      };

  /** One recorded structured-log line. */
  private record Line(String level, String event, Map<String, ?> fields) {}

  /** A real {@link StructuredLogger} that also records every info/warn line. */
  private static final class RecordingLogger extends StructuredLogger {
    final List<Line> lines = new CopyOnWriteArrayList<>();

    RecordingLogger() {
      super(TestProperties.foundation(), new ObjectMapper());
    }

    @Override
    public void info(String event, String message, Map<String, ?> fields) {
      lines.add(new Line("INFO", event, fields));
      super.info(event, message, fields);
    }

    @Override
    public void warn(String event, String message, Map<String, ?> fields) {
      lines.add(new Line("WARN", event, fields));
      super.warn(event, message, fields);
    }

    List<Line> named(String event) {
      return lines.stream().filter(l -> l.event().equals(event)).toList();
    }
  }

  /** Reports an empty batch on every pass and records the worker thread. */
  private static class StubRelay extends OutboxRelay {
    final CountDownLatch firstDrain = new CountDownLatch(1);
    volatile Thread worker;

    StubRelay() {
      super(null, envelope -> EventBackbone.PublishOutcome.PUBLISHED, NO_TX);
    }

    @Override
    public RelayResult drainOnce(int batchSize) {
      worker = Thread.currentThread();
      firstDrain.countDown();
      return RelayResult.empty();
    }
  }

  /** Its first pass blocks, ignoring interrupts, until {@link #release} opens: an in-flight batch that outlives the bound. */
  private static final class BlockedRelay extends StubRelay {
    final CountDownLatch release = new CountDownLatch(1);

    @Override
    public RelayResult drainOnce(int batchSize) {
      worker = Thread.currentThread();
      firstDrain.countDown();
      boolean interrupted = false;
      while (true) {
        try {
          if (release.await(60, TimeUnit.SECONDS)) {
            break;
          }
        } catch (InterruptedException e) {
          interrupted = true; // keep blocking, like a publish stuck at a socket
        }
      }
      if (interrupted) {
        Thread.currentThread().interrupt();
      }
      return RelayResult.empty();
    }
  }

  private static PublicationRelayLifecycle lifecycle(
      OutboxRelay ke, OutboxRelay qb, RecordingLogger log, Duration stopBound) {
    Map<String, OutboxRelay> relays = new LinkedHashMap<>();
    relays.put(PublicationRelayLifecycle.KNOWLEDGE_ENGINE, ke);
    relays.put(PublicationRelayLifecycle.QUESTION_BANK, qb);
    return new PublicationRelayLifecycle(relays, log, OpenTelemetry.noop(), 10, stopBound);
  }

  @Test
  void bothWorkersEndingInsideTheBoundLogStoppedWithJoinedTrue() throws InterruptedException {
    StubRelay ke = new StubRelay();
    StubRelay qb = new StubRelay();
    RecordingLogger log = new RecordingLogger();
    PublicationRelayLifecycle lifecycle = lifecycle(ke, qb, log, Duration.ofSeconds(35));

    lifecycle.start();
    assertThat(ke.firstDrain.await(10, TimeUnit.SECONDS)).isTrue();
    assertThat(qb.firstDrain.await(10, TimeUnit.SECONDS)).isTrue();
    assertThat(lifecycle.isRunning()).isTrue();
    assertThat(ke.worker.getName()).isEqualTo("kpss-outbox-relay-knowledge-engine");
    assertThat(qb.worker.getName()).isEqualTo("kpss-outbox-relay-question-bank");

    lifecycle.stop();

    assertThat(lifecycle.isRunning()).isFalse();
    assertThat(ke.worker.isAlive()).isFalse();
    assertThat(qb.worker.isAlive()).isFalse();
    assertThat(log.named("publication.relay.stop_bound_exceeded")).isEmpty();
    List<Line> stopped = log.named("publication.relay.stopped");
    assertThat(stopped).hasSize(1);
    assertThat(stopped.get(0).level()).isEqualTo("INFO");
    assertThat(stopped.get(0).fields().get("joined")).isEqualTo(true);
    assertThat(stopped.get(0).fields().get("still_alive")).isEqualTo(List.of());
    assertThat(stopped.get(0).fields().get("relays")).isEqualTo(List.of("knowledge_engine", "question_bank"));

    lifecycle.stop(); // idempotent: a second stop logs nothing more
    assertThat(log.named("publication.relay.stopped")).hasSize(1);
  }

  @Test
  void aWorkerBlockedPastTheBoundIsReportedStillAliveAndStopReturnsAtTheBound() throws InterruptedException {
    StubRelay ke = new StubRelay();
    BlockedRelay qb = new BlockedRelay();
    RecordingLogger log = new RecordingLogger();
    PublicationRelayLifecycle lifecycle = lifecycle(ke, qb, log, Duration.ofMillis(300));

    lifecycle.start();
    try {
      assertThat(ke.firstDrain.await(10, TimeUnit.SECONDS)).isTrue();
      assertThat(qb.firstDrain.await(10, TimeUnit.SECONDS)).as("the QB worker is inside its in-flight batch").isTrue();

      long started = System.nanoTime();
      lifecycle.stop();
      long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);

      // returned at the lifecycle bound, not after the runner's own 30 s join
      assertThat(elapsedMs).isGreaterThanOrEqualTo(250).isLessThan(10_000);
      assertThat(lifecycle.isRunning()).isFalse();
      assertThat(ke.worker.isAlive()).as("the KE worker drained and ended").isFalse();
      assertThat(qb.worker.isAlive()).as("the QB worker is still blocked").isTrue();

      assertThat(log.named("publication.relay.stopped")).isEmpty();
      List<Line> exceeded = log.named("publication.relay.stop_bound_exceeded");
      assertThat(exceeded).hasSize(1);
      assertThat(exceeded.get(0).level()).isEqualTo("WARN");
      assertThat(exceeded.get(0).fields().get("joined")).isEqualTo(false);
      assertThat(exceeded.get(0).fields().get("still_alive")).isEqualTo(List.of("question_bank"));
    } finally {
      qb.release.countDown();
    }
    // once its batch completes, the blocked worker sees the stop request and ends
    qb.worker.join(10_000);
    assertThat(qb.worker.isAlive()).as("the released QB worker ended").isFalse();
  }

  /**
   * The case {@link dev.kpssos.platform.foundation.outbox.RelayRunner#isWorkerAlive()} exists for: the runner's OWN
   * bounded stop returns (its stopper thread ends well inside the lifecycle bound) while its worker is still blocked.
   * {@code joined} must be decided by the worker thread, not by the stopper: {@code joined=false}, {@code
   * still_alive=[question_bank]}, one WARN, and {@code stop()} returns long before the lifecycle bound.
   */
  @Test
  void aRunnerStopThatReturnsWhileItsWorkerIsStillAliveIsReportedNotJoined() throws InterruptedException {
    StubRelay ke = new StubRelay();
    BlockedRelay qb = new BlockedRelay();
    RecordingLogger log = new RecordingLogger();
    Map<String, OutboxRelay> relays = new LinkedHashMap<>();
    relays.put(PublicationRelayLifecycle.KNOWLEDGE_ENGINE, ke);
    relays.put(PublicationRelayLifecycle.QUESTION_BANK, qb);
    // lifecycle bound 30 s, each runner joins its worker for only 200 ms
    PublicationRelayLifecycle lifecycle =
        new PublicationRelayLifecycle(relays, log, OpenTelemetry.noop(), 10, Duration.ofSeconds(30), Duration.ofMillis(200));

    lifecycle.start();
    try {
      assertThat(ke.firstDrain.await(10, TimeUnit.SECONDS)).isTrue();
      assertThat(qb.firstDrain.await(10, TimeUnit.SECONDS)).as("the QB worker is inside its in-flight batch").isTrue();

      long started = System.nanoTime();
      lifecycle.stop();
      long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);

      // the stoppers ended at the runners' 200 ms join, far inside the 30 s lifecycle bound
      assertThat(elapsedMs).isGreaterThanOrEqualTo(150).isLessThan(10_000);
      assertThat(lifecycle.isRunning()).isFalse();
      assertThat(ke.worker.isAlive()).isFalse();
      assertThat(qb.worker.isAlive()).as("the QB worker is still blocked after its runner's stop returned").isTrue();

      assertThat(log.named("publication.relay.stopped")).as("never reported as joined").isEmpty();
      List<Line> exceeded = log.named("publication.relay.stop_bound_exceeded");
      assertThat(exceeded).hasSize(1);
      assertThat(exceeded.get(0).level()).isEqualTo("WARN");
      assertThat(exceeded.get(0).fields().get("joined")).isEqualTo(false);
      assertThat(exceeded.get(0).fields().get("still_alive")).isEqualTo(List.of("question_bank"));
      assertThat(exceeded.get(0).fields().get("relays")).isEqualTo(List.of("knowledge_engine", "question_bank"));
      assertThat((Long) exceeded.get(0).fields().get("elapsed_ms")).isLessThan(10_000L);
    } finally {
      qb.release.countDown();
    }
    qb.worker.join(10_000);
    assertThat(qb.worker.isAlive()).as("the released QB worker ended").isFalse();

    lifecycle.stop(); // idempotent: nothing more is logged
    assertThat(log.named("publication.relay.stop_bound_exceeded")).hasSize(1);
    assertThat(log.named("publication.relay.stopped")).isEmpty();
  }

  @Test
  void theProductionConstructorKeepsTheRunnersDefaultStopJoinInsideTheLifecycleBound() {
    // the configuration's 35 s lifecycle bound sits above the runners' default 30 s join, so a runner's own bounded
    // drain (the backbone socket bound firing inside it) is waited for before the lifecycle gives up
    assertThat(dev.kpssos.platform.foundation.outbox.RelayRunner.DEFAULT_STOP_JOIN).isEqualTo(Duration.ofSeconds(30));
    assertThat(PublicationRelayConfiguration.STOP_BOUND)
        .isGreaterThan(dev.kpssos.platform.foundation.outbox.RelayRunner.DEFAULT_STOP_JOIN);
  }
}
