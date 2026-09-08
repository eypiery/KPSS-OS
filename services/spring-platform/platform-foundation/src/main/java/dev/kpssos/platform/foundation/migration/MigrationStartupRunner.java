package dev.kpssos.platform.foundation.migration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * The explicit startup path: run forward migrations before the application serves traffic.
 * When {@code fail-closed} is set (the default) a failed migration aborts startup rather
 * than letting a half-migrated process take requests. Independent of fail-closed, a failed
 * or not-run migration keeps {@code /health/ready} at 503 (§DP30 gating capability).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class MigrationStartupRunner implements ApplicationRunner {

  private static final Logger LOG = LoggerFactory.getLogger(MigrationStartupRunner.class);

  private final PlatformMigrationRunner runner;

  public MigrationStartupRunner(PlatformMigrationRunner runner) {
    this.runner = runner;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (!runner.runOnStartup()) {
      LOG.warn("kpss.platform.migration.run-on-startup=false — skipping startup migration");
      return;
    }
    MigrationOutcome outcome = runner.migrate();
    if (!outcome.healthy() && runner.failClosed()) {
      throw new IllegalStateException(
          "Startup migration did not reach head (" + outcome.status() + "): " + outcome.detail());
    }
  }
}
