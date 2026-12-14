package dev.kpssos.platform.planner.port;

/**
 * A learner's materialization eligibility, exactly the three outcomes of the Account Lifecycle {@code
 * MaterializationEligibilityQuery} (WAVE8_EXECUTION_BRIEF §2 T3), which deliberately gives one code for every refusal.
 */
public enum PlannerEligibility {
  /** The learner may be materialized. */
  ELIGIBLE,
  /** Every refusal ({@code MATERIALIZATION_NOT_ELIGIBLE}): rejected ({@code INELIGIBLE}), counted, never imported (D-W8-11). */
  INELIGIBLE,
  /**
   * {@code MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED}: rejected with reason {@code ELIGIBILITY_NOT_ESTABLISHED}, nothing
   * imported, never admitted.
   */
  NOT_ESTABLISHED
}
