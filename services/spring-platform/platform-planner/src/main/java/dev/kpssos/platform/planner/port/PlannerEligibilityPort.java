package dev.kpssos.platform.planner.port;

import java.util.UUID;

/**
 * The backfill's eligibility seam (WAVE8_EXECUTION_BRIEF §2 T3). Implemented in the composition root (W8-H {@code
 * AccountEligibilityPlannerAdapter}) over the Account Lifecycle {@code MaterializationEligibilityQuery}; any failure other
 * than the three expected answers propagates (fail closed).
 */
public interface PlannerEligibilityPort {

  /** The learner's eligibility; never {@code null}. */
  PlannerEligibility eligibilityOf(UUID userId);
}
