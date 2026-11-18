package dev.kpssos.platform.app.learning;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.LearningRuntimePrivilegeGuard;
import java.util.Objects;

/**
 * The exact-boundary gate of the Learning import-only identity ({@code kpss_learning_backfill}; WAVE7_EXECUTION_BRIEF §2
 * T12, KE {@code KnowledgeEngineBackfillPrivilegeGuard} precedent). It verifies the backfill pool against its V019
 * boundary through W7-A's {@link LearningRuntimePrivilegeGuard} at {@link LearningRuntimePrivilegeGuard.Boundary#BACKFILL}
 * and is called by {@link LearningBackfillRunner} BEFORE anything is read or imported: an under- or over-privileged
 * backfill role aborts startup. It is deliberately not an {@code ApplicationRunner} itself (only the runner enforces it,
 * once, in order).
 */
public final class LearningBackfillPrivilegeGuard {

  private final LearningRuntimePrivilegeGuard delegate;

  public LearningBackfillPrivilegeGuard(ContextBoundDataSource backfillDataSource, StructuredLogger log) {
    this.delegate =
        new LearningRuntimePrivilegeGuard(
            Objects.requireNonNull(backfillDataSource, "backfillDataSource"), Objects.requireNonNull(log, "log"), LearningRuntimePrivilegeGuard.Boundary.BACKFILL);
  }

  /** @throws dev.kpssos.platform.foundation.persistence.PlatformConfigurationException when the boundary does not match */
  public void enforce() {
    delegate.enforce();
  }
}
