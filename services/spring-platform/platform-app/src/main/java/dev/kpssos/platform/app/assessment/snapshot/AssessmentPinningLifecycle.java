package dev.kpssos.platform.app.assessment.snapshot;

import dev.kpssos.platform.assessment.pinning.PinningPassResult;
import dev.kpssos.platform.assessment.pinning.QuestionPinningConsumer;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import java.time.Duration;
import java.util.Map;
import java.util.Objects;
import org.springframework.context.SmartLifecycle;

/**
 * Drives the Assessment {@link QuestionPinningConsumer} on one named daemon thread ({@value #THREAD_NAME}) while the
 * context runs (only when {@code kpss.platform.assessment.pinning.enabled=true}).
 *
 * <p>A pass that read rows is followed at once by the next; an empty pass waits {@link #IDLE}; an infrastructure error
 * (backbone or Assessment DB unavailable) is logged with its class name only and retried after {@link #RETRY}. A pass
 * that raised an incident HALTS the consumer: the thread logs one error line (code only) and ends; nothing polls again in
 * this process. Logs carry bounded labels and counts only — never question content, an answer key or a URL.
 */
public final class AssessmentPinningLifecycle implements SmartLifecycle {

  public static final String THREAD_NAME = "kpss-assessment-pinning";
  static final Duration IDLE = Duration.ofSeconds(1);
  static final Duration RETRY = Duration.ofSeconds(5);
  static final Duration STOP_BOUND = Duration.ofSeconds(10);

  private final QuestionPinningConsumer consumer;
  private final StructuredLogger log;
  private volatile boolean running;
  private Thread worker;

  public AssessmentPinningLifecycle(QuestionPinningConsumer consumer, StructuredLogger log) {
    this.consumer = Objects.requireNonNull(consumer, "consumer");
    this.log = Objects.requireNonNull(log, "log");
  }

  @Override
  public synchronized void start() {
    if (running) return;
    running = true;
    worker = new Thread(this::loop, THREAD_NAME);
    worker.setDaemon(true);
    worker.start();
    log.info("assessment.pinning.started", "assessment question pinning started", Map.of("thread", THREAD_NAME));
  }

  private void loop() {
    while (running && !Thread.currentThread().isInterrupted()) {
      Duration pause;
      try {
        PinningPassResult result = consumer.runOnce();
        if (result.halted()) {
          log.error(
              "assessment.pinning.halted",
              "assessment question pinning halted on an incident",
              null,
              Map.of("code", String.valueOf(result.incident()), "read", result.read(), "pinned", result.pinned()));
          return;
        }
        if (result.read() > 0) {
          log.info(
              "assessment.pinning.batch",
              "assessment question pinning pass",
              Map.of("read", result.read(), "pinned", result.pinned(), "deduplicated", result.deduplicated()));
        }
        pause = result.read() > 0 ? Duration.ZERO : IDLE;
      } catch (RuntimeException failure) {
        log.warn(
            "assessment.pinning.retry",
            "assessment question pinning pass failed; retrying",
            Map.of("error", failure.getClass().getSimpleName()));
        pause = RETRY;
      }
      if (!pause.isZero()) {
        try {
          Thread.sleep(pause.toMillis());
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
          return;
        }
      }
    }
  }

  @Override
  public synchronized void stop() {
    if (!running) return;
    running = false;
    Thread t = worker;
    worker = null;
    if (t != null) {
      t.interrupt();
      try {
        t.join(STOP_BOUND.toMillis());
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }
    log.info("assessment.pinning.stopped", "assessment question pinning stopped", Map.of("thread", THREAD_NAME));
  }

  @Override
  public boolean isRunning() {
    return running;
  }

  /** True while the worker thread is alive (false after a halt or a stop). */
  public boolean isWorkerAlive() {
    Thread t = worker;
    return t != null && t.isAlive();
  }
}
