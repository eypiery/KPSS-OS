package dev.kpssos.platform.foundation.migration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * The explicit startup path (§DP30):
 *
 * <ul>
 *   <li>{@code run-on-startup=true} — run forward migrations. When {@code fail-closed} (the
 *       default) a failed migration aborts startup rather than serving a half-migrated
 *       process.
 *   <li>{@code run-on-startup=false} — migrations are a separate job; the runner instead
 *       VERIFIES (read-only, no schema-owner rights) that the schema is at head. A
 *       fail-closed startup aborts if it is not (§M9.6 R3B).
 * </ul>
 *
 * Independent of fail-closed, a failed / not-at-head migration keeps {@code /health/ready}
 * at 503 (§DP30 gating capability).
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
    MigrationOutcome outcome;
    if (runner.runOnStartup()) {
      outcome = runner.migrate();
    } else {
      LOG.info(
          "kpss.platform.migration.run-on-startup=false — verifying the schema is at head"
              + " (migrations run as a separate job)");
      outcome = runner.verifyAtHead();
    }

    if (!outcome.healthy() && runner.failClosed()) {
      throw new IllegalStateException(
          "Startup migration gate failed (" + outcome.status() + "): " + outcome.detail());
    }
  }
}
