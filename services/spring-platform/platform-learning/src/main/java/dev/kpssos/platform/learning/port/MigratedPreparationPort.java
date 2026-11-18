package dev.kpssos.platform.learning.port;

import java.util.UUID;

/**
 * Attribution of a learner to their migrated baseline Preparation (WAVE7_EXECUTION_BRIEF §2 T8). Implemented in the
 * composition root (W7-H) over {@code MigratedBaselinePreparationQuery.execute(userId)} plus the injected {@code
 * BaselineTarget}: {@code NO_MIGRATED_BASELINE_PREPARATION} maps to {@link PreparationScope.NoBaseline}, {@code
 * MIGRATION_BASELINE_INTEGRITY_VIOLATION} to {@link PreparationScope.IntegrityViolation}, and any other failure
 * propagates (fail closed).
 */
public interface MigratedPreparationPort {

  /** The learner's attribution; never {@code null}. */
  PreparationScope scopeOf(UUID userId);
}
