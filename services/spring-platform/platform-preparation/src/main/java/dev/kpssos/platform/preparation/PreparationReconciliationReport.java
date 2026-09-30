package dev.kpssos.platform.preparation;

import java.util.List;

/**
 * The result of reconciling the local baseline migration against the confirmed-learner source
 * (MIGRATION_ROADMAP §M13.4 "Validation"). Mismatch messages carry only an abbreviated user id so
 * a report never leaks full learner identifiers into logs.
 *
 * @param confirmedLearners distinct learners the source enumerated
 * @param migratedBaselineCount {@code migration_baseline} Preparations recorded from the target's
 *     {@code migrated_from}; must equal {@code confirmedLearners}
 * @param learnersWithMultiplePreparations learners who own more than one Preparation — VALID and
 *     expected once a user has created another; "exactly one migrated baseline" is required,
 *     "exactly one Preparation" is FORBIDDEN
 * @param learnersSelectedElsewhere learners whose selected pointer targets a Preparation other
 *     than their baseline (they switched) — informational, not a mismatch
 * @param mismatches up to a bounded number of human-readable mismatches
 * @param omittedMismatches mismatches beyond the bound that were counted but not listed
 */
public record PreparationReconciliationReport(
    long confirmedLearners,
    long migratedBaselineCount,
    long learnersWithMultiplePreparations,
    long learnersSelectedElsewhere,
    List<String> mismatches,
    long omittedMismatches) {

  public PreparationReconciliationReport {
    mismatches = List.copyOf(mismatches);
  }

  /** True iff every confirmed learner reconciled with no mismatch and the totals agree. */
  public boolean isExactMatch() {
    return mismatches.isEmpty() && omittedMismatches == 0 && confirmedLearners == migratedBaselineCount;
  }
}
