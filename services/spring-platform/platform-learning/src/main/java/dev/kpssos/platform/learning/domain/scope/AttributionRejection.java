package dev.kpssos.platform.learning.domain.scope;

/**
 * W7-D2 — why a learner is not attributed: exactly the two attribution values of the V019 checkpoint rejection-reason
 * CHECK ({@code learning_backfill_checkpoint}, WAVE7_EXECUTION_BRIEF §2 T2 item 7). The eligibility reasons of the same
 * CHECK ({@code ELIGIBILITY_NOT_ESTABLISHED}, {@code INELIGIBLE}) belong to the eligibility port, not to attribution.
 */
public enum AttributionRejection {
  /** No migrated baseline Preparation: the learner is parked (checkpoint {@code rejected}, counted, nothing imported). */
  NO_BASELINE,
  /** The baseline record is inconsistent: the learner is quarantined. */
  INTEGRITY_VIOLATION
}
