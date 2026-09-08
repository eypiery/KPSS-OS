package dev.kpssos.platform.foundation.health;

import dev.kpssos.platform.foundation.migration.MigrationOutcome;
import dev.kpssos.platform.foundation.migration.PlatformMigrationRunner;
import org.springframework.stereotype.Component;

/** Readiness fails until the schema is verified at head (§DP30 gating capability). */
@Component
public class MigrationReadinessCheck implements ReadinessCheck {

  private final PlatformMigrationRunner runner;

  public MigrationReadinessCheck(PlatformMigrationRunner runner) {
    this.runner = runner;
  }

  @Override
  public String name() {
    return "migration";
  }

  @Override
  public Result check() {
    MigrationOutcome outcome = runner.lastOutcome();
    if (outcome.healthy()) {
      return Result.up("head=" + outcome.currentVersion());
    }
    return Result.down(outcome.status().name().toLowerCase());
  }
}
