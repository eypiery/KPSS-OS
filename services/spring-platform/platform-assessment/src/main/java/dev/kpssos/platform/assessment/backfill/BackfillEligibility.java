package dev.kpssos.platform.assessment.backfill;

import java.util.UUID;

/**
 * Per-user materialization eligibility for the historical backfill (WAVE9_EXECUTION_BRIEF §2 T8, §M40). The composition
 * root adapts Account Lifecycle's {@code MaterializationEligibilityQuery}; this module never reads Account data. Any
 * failure other than the two typed refusals propagates (fail closed).
 */
public interface BackfillEligibility {

  /** The eligibility answer for one user. */
  enum Answer {
    /** Materialization is allowed: the user's baseline set is replaced. */
    ELIGIBLE,
    /** Not eligible (pending deletion / terminated): skipped and counted, nothing written. */
    INELIGIBLE,
    /** No standing established: skipped and counted, nothing written. */
    NOT_ESTABLISHED
  }

  Answer eligibilityOf(UUID userId);
}
