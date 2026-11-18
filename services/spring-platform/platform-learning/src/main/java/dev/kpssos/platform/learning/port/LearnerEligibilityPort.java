package dev.kpssos.platform.learning.port;

import java.util.UUID;

/**
 * The backfill's eligibility seam (WAVE7_EXECUTION_BRIEF §1 C23, §2 T3). Implemented in the composition root (W7-H)
 * over the Account Lifecycle {@code MaterializationEligibilityQuery}; any failure other than the three expected answers
 * propagates (fail closed).
 */
public interface LearnerEligibilityPort {

  /** The learner's eligibility; never {@code null}. */
  LearnerEligibility eligibilityOf(UUID userId);
}
