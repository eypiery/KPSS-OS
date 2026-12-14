package dev.kpssos.platform.planner.port;

import java.util.UUID;

/**
 * Attribution of a learner to their migrated baseline Preparation (WAVE8_EXECUTION_BRIEF §2 T8). Implemented in the
 * composition root (W8-H {@code MigratedPreparationPlannerAdapter}) over {@code
 * MigratedBaselinePreparationQuery.execute(userId)} plus the injected {@code BaselineTarget}: {@code
 * NO_MIGRATED_BASELINE_PREPARATION} maps to {@link PlannerPreparationScope.NoBaseline}, {@code
 * MIGRATION_BASELINE_INTEGRITY_VIOLATION} to {@link PlannerPreparationScope.IntegrityViolation}, and any other failure
 * propagates (fail closed).
 */
public interface PlannerPreparationPort {

  /** The learner's attribution; never {@code null}. */
  PlannerPreparationScope scopeOf(UUID userId);
}
