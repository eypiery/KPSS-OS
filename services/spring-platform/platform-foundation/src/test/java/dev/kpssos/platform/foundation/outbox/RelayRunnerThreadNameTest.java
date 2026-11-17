package dev.kpssos.platform.foundation.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;

/**
 * W6-R (WAVE6_EXECUTION_BRIEF §4 W6-R): {@link RelayRunner}'s additive thread-name constructor. Several relays in one
 * process run on distinctly named worker threads; the original constructors keep {@value
 * RelayRunner#DEFAULT_THREAD_NAME}. No database: the relay's {@code drainOnce} is replaced by a recording stub, so the
 * test observes only the runner's own threading.
 */
class RelayRunnerThreadNameTest {

  /** Never asked for a transaction: {@link RecordingRelay} overrides {@code drainOnce}. */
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

  /** Records the thread every drain pass runs on; always reports an empty batch. */
  private static final class RecordingRelay extends OutboxRelay {
    final List<Thread> drainThreads = new CopyOnWriteArrayList<>();
    final CountDownLatch firstDrain = new CountDownLatch(1);

    RecordingRelay() {
      super(null, envelope -> EventBackbone.PublishOutcome.PUBLISHED, NO_TX);
    }

    @Override
    public RelayResult drainOnce(int batchSize) {
      drainThreads.add(Thread.currentThread());
      firstDrain.countDown();
      return RelayResult.empty();
    }
  }

  private static Thread runAndStop(RelayRunner runner, RecordingRelay relay) throws InterruptedException {
    runner.start();
    try {
      assertThat(relay.firstDrain.await(10, TimeUnit.SECONDS)).as("the worker drained at least once").isTrue();
      assertThat(runner.isRunning()).isTrue();
    } finally {
      runner.stop();
    }
    Thread worker = relay.drainThreads.get(0);
    assertThat(relay.drainThreads).as("one worker thread runs every pass").allMatch(t -> t == worker);
    assertThat(worker.isAlive()).as("stop() joined the worker").isFalse();
    assertThat(runner.isRunning()).isFalse();
    return worker;
  }

  @Test
  void theNamedConstructorRunsTheLoopOnADaemonThreadWithThatName() throws InterruptedException {
    RecordingRelay relay = new RecordingRelay();
    RelayRunner runner = new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, "kpss-outbox-relay-knowledge-engine");
    assertThat(runner.threadName()).isEqualTo("kpss-outbox-relay-knowledge-engine");

    Thread worker = runAndStop(runner, relay);
    assertThat(worker.getName()).isEqualTo("kpss-outbox-relay-knowledge-engine");
    assertThat(worker.isDaemon()).isTrue();
    assertThat(worker).isNotSameAs(Thread.currentThread());
  }

  @Test
  void twoRunnersInOneProcessRunOnDistinctlyNamedThreads() throws InterruptedException {
    RecordingRelay keRelay = new RecordingRelay();
    RecordingRelay qbRelay = new RecordingRelay();
    RelayRunner ke = new RelayRunner(keRelay, TestLoggers.noop(), 10, 5, 5, "kpss-outbox-relay-knowledge-engine");
    RelayRunner qb = new RelayRunner(qbRelay, TestLoggers.noop(), 10, 5, 5, "kpss-outbox-relay-question-bank");
    ke.start();
    qb.start();
    try {
      assertThat(keRelay.firstDrain.await(10, TimeUnit.SECONDS)).isTrue();
      assertThat(qbRelay.firstDrain.await(10, TimeUnit.SECONDS)).isTrue();
    } finally {
      ke.stop();
      qb.stop();
    }
    assertThat(keRelay.drainThreads.get(0).getName()).isEqualTo("kpss-outbox-relay-knowledge-engine");
    assertThat(qbRelay.drainThreads.get(0).getName()).isEqualTo("kpss-outbox-relay-question-bank");
    assertThat(keRelay.drainThreads.get(0).isAlive()).isFalse();
    assertThat(qbRelay.drainThreads.get(0).isAlive()).isFalse();
  }

  @Test
  void theOriginalConstructorsKeepTheDefaultThreadName() throws InterruptedException {
    RecordingRelay threeArg = new RecordingRelay();
    RelayRunner a = new RelayRunner(threeArg, TestLoggers.noop(), 10);
    assertThat(a.threadName()).isEqualTo("kpss-outbox-relay").isEqualTo(RelayRunner.DEFAULT_THREAD_NAME);
    assertThat(runAndStop(a, threeArg).getName()).isEqualTo("kpss-outbox-relay");

    RecordingRelay fiveArg = new RecordingRelay();
    RelayRunner b = new RelayRunner(fiveArg, TestLoggers.noop(), 10, 5, 5);
    assertThat(runAndStop(b, fiveArg).getName()).isEqualTo("kpss-outbox-relay");
  }

  @Test
  void isWorkerAliveTracksTheWorkerThreadItselfAcrossStartAndStop() throws InterruptedException {
    RecordingRelay relay = new RecordingRelay();
    RelayRunner runner = new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, "kpss-outbox-relay-question-bank");
    assertThat(runner.isWorkerAlive()).as("no worker before the first start").isFalse();
    runner.start();
    try {
      assertThat(relay.firstDrain.await(10, TimeUnit.SECONDS)).isTrue();
      assertThat(runner.isWorkerAlive()).as("the worker runs").isTrue();
    } finally {
      runner.stop();
    }
    assertThat(relay.drainThreads.get(0).isAlive()).isFalse();
    assertThat(runner.isWorkerAlive()).as("stop() joined the worker, and isWorkerAlive reports the worker itself").isFalse();
  }

  /** Its first pass blocks, ignoring interrupts, until {@link #release} opens (a publish stuck at a backbone socket). */
  private static final class BlockedRelay extends OutboxRelay {
    final CountDownLatch inFlight = new CountDownLatch(1);
    final CountDownLatch release = new CountDownLatch(1);
    volatile Thread worker;

    BlockedRelay() {
      super(null, envelope -> EventBackbone.PublishOutcome.PUBLISHED, NO_TX);
    }

    @Override
    public RelayResult drainOnce(int batchSize) {
      worker = Thread.currentThread();
      inFlight.countDown();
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

  @Test
  void stopReturningAtItsJoinBoundWhileTheWorkerIsStillAliveIsReportedByIsWorkerAlive() throws InterruptedException {
    BlockedRelay relay = new BlockedRelay();
    RelayRunner runner =
        new RelayRunner(
            relay, TestLoggers.noop(), 10, 5, 5, "kpss-outbox-relay-question-bank", java.time.Duration.ofMillis(200));
    assertThat(runner.stopJoin()).isEqualTo(java.time.Duration.ofMillis(200));
    runner.start();
    try {
      assertThat(relay.inFlight.await(10, TimeUnit.SECONDS)).as("the worker is inside its in-flight batch").isTrue();

      long started = System.nanoTime();
      runner.stop();
      long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);

      assertThat(elapsedMs).as("stop() returned at its own join bound").isGreaterThanOrEqualTo(150).isLessThan(10_000);
      assertThat(runner.isRunning()).as("the runner no longer claims to run").isFalse();
      assertThat(relay.worker.isAlive()).as("the worker itself is still blocked").isTrue();
      assertThat(runner.isWorkerAlive()).as("isWorkerAlive reports the still-alive worker after stop() returned").isTrue();
    } finally {
      relay.release.countDown();
    }
    // once its batch completes, the worker sees the stop request and ends
    relay.worker.join(10_000);
    assertThat(relay.worker.isAlive()).isFalse();
    assertThat(runner.isWorkerAlive()).as("the released worker ended").isFalse();
  }

  @Test
  void theOriginalConstructorsKeepTheDefaultStopJoinAndANonPositiveBoundIsRefused() {
    RecordingRelay relay = new RecordingRelay();
    assertThat(new RelayRunner(relay, TestLoggers.noop(), 10).stopJoin()).isEqualTo(RelayRunner.DEFAULT_STOP_JOIN);
    assertThat(new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, "x").stopJoin())
        .isEqualTo(RelayRunner.DEFAULT_STOP_JOIN)
        .isEqualTo(java.time.Duration.ofSeconds(30));
    assertThatThrownBy(() -> new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, "x", java.time.Duration.ZERO))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, "x", java.time.Duration.ofMillis(-1)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, "x", null))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void aBlankOrMissingThreadNameIsRefused() {
    RecordingRelay relay = new RecordingRelay();
    assertThatThrownBy(() -> new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, null))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, "  "))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void aStoppedRunnerRestartsOnAFreshThreadWithTheSameName() throws InterruptedException {
    RecordingRelay relay = new RecordingRelay();
    RelayRunner runner = new RelayRunner(relay, TestLoggers.noop(), 10, 5, 5, "kpss-outbox-relay-question-bank");
    Thread one = runAndStop(runner, relay);

    int before = relay.drainThreads.size();
    runner.start();
    try {
      long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
      while (relay.drainThreads.size() == before && System.nanoTime() < deadline) {
        Thread.sleep(5);
      }
    } finally {
      runner.stop();
    }
    assertThat(relay.drainThreads.size()).as("the restarted runner drained again").isGreaterThan(before);
    Thread two = relay.drainThreads.get(relay.drainThreads.size() - 1);
    assertThat(two).isNotSameAs(one);
    assertThat(two.getName()).isEqualTo("kpss-outbox-relay-question-bank");
    assertThat(two.isAlive()).isFalse();
  }
}
