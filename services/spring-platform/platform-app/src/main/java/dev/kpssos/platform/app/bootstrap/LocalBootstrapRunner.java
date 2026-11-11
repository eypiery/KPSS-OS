package dev.kpssos.platform.app.bootstrap;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;

/**
 * Runs the {@link LocalBootstrapCommand} once at startup (after the migration and runtime-privilege gates) and prints
 * the report to standard output; a structured log line carries the bounded outcome. A refusal or a failing step aborts
 * startup — the command is never half-reported as success. Exists only behind {@link LocalBootstrapEnabledCondition}.
 */
public final class LocalBootstrapRunner implements ApplicationRunner, Ordered {

  private final LocalBootstrapCommand command;
  private final String correlationId;
  private final StructuredLogger log;
  private final AtomicReference<LocalBootstrapReport> lastReport = new AtomicReference<>();

  public LocalBootstrapRunner(LocalBootstrapCommand command, String correlationId, StructuredLogger log) {
    this.command = command;
    this.correlationId = correlationId;
    this.log = log;
  }

  @Override
  public int getOrder() {
    return Ordered.LOWEST_PRECEDENCE;
  }

  @Override
  public void run(ApplicationArguments args) {
    LocalBootstrapReport report = command.run(correlationId);
    lastReport.set(report);
    report.lines().forEach(System.out::println);
    log.info(
        "platform.local_bootstrap.completed",
        "Local Wave 3 bootstrap finished",
        Map.of(
            "clean", report.clean(),
            "baseline_created", report.baselineMigration().created(),
            "confirmed_learners", report.preparationReconciliation().confirmedLearners()));
  }

  /** The report of the startup run (null before it ran). */
  public LocalBootstrapReport lastReport() {
    return lastReport.get();
  }
}
