package dev.kpssos.platform.app.planner;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.planner.PlannerRuntimePrivilegeGuard;
import java.util.Objects;

/**
 * The exact-boundary gate of the Planner import-only identity ({@code kpss_planner_backfill}; WAVE8_EXECUTION_BRIEF §2
 * T12, W7-H {@code LearningBackfillPrivilegeGuard} precedent). It verifies the backfill pool against its V020 boundary
 * through W8-A's {@link PlannerRuntimePrivilegeGuard} at {@link PlannerRuntimePrivilegeGuard.Boundary#BACKFILL} and is
 * called by {@link PlannerBackfillRunner} BEFORE anything is read or imported: an under- or over-privileged backfill role
 * aborts startup. It is deliberately not an {@code ApplicationRunner} itself (only the runner enforces it, once, in order;
 * a second {@code PlannerRuntimePrivilegeGuard} bean would run on its own).
 */
public final class PlannerBackfillPrivilegeGuard {

  private final PlannerRuntimePrivilegeGuard delegate;

  public PlannerBackfillPrivilegeGuard(ContextBoundDataSource backfillDataSource, StructuredLogger log) {
    this.delegate =
        new PlannerRuntimePrivilegeGuard(
            Objects.requireNonNull(backfillDataSource, "backfillDataSource"), Objects.requireNonNull(log, "log"), PlannerRuntimePrivilegeGuard.Boundary.BACKFILL);
  }

  /** @throws dev.kpssos.platform.foundation.persistence.PlatformConfigurationException when the boundary does not match */
  public void enforce() {
    delegate.enforce();
  }
}
