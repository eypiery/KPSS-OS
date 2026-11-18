package dev.kpssos.platform.learning.port;

/**
 * A learner's materialization eligibility, exactly the three outcomes of the Account Lifecycle {@code
 * MaterializationEligibilityQuery} (WAVE7_EXECUTION_BRIEF §2 T3), which deliberately gives one code for every refusal:
 * a pending deletion and a terminated account are skipped alike (no resurrection, C23).
 */
public enum LearnerEligibility {
  /** The learner may be materialized. */
  ELIGIBLE,
  /** Every refusal ({@code MATERIALIZATION_NOT_ELIGIBLE}): skipped, counted, never imported. */
  INELIGIBLE,
  /**
   * {@code MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED} — an expected answer while Account Lifecycle initialization is
   * incomplete. Parked like a learner without a baseline: counted, checkpoint {@code rejected} with reason {@code
   * ELIGIBILITY_NOT_ESTABLISHED}, nothing imported, never admitted.
   */
  NOT_ESTABLISHED
}
