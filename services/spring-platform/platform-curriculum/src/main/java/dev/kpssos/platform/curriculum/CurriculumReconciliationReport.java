package dev.kpssos.platform.curriculum;

import java.util.List;

/**
 * The result of comparing an imported {@link CurriculumVersion} against the {@link
 * LegacyCurriculumSource} tree it was built from, node-for-node (MIGRATION_ROADMAP §M13.2: "a
 * reconciliation compares the published CurriculumVersion tree against the current
 * subjects/topics tree node-for-node").
 *
 * <p>{@link #ownershipSplitFields()} names the legacy fields this reconciliation deliberately
 * does NOT compare because §M13.1 assigns them to {@code ExamVersion} (Exam Catalog), not
 * Curriculum Registry — their absence from the comparison is an explicit, documented ownership
 * decision, never an unexplained gap.
 */
public record CurriculumReconciliationReport(
    int legacySubjectCount,
    int importedSubjectCount,
    int legacyTopicCount,
    int importedTopicCount,
    List<String> mismatches,
    List<String> ownershipSplitFields) {

  public CurriculumReconciliationReport {
    mismatches = List.copyOf(mismatches);
    ownershipSplitFields = List.copyOf(ownershipSplitFields);
  }

  /** True iff every subject and every topic matched node-for-node with no mismatches at all. */
  public boolean isNodeForNodeMatch() {
    return mismatches.isEmpty()
        && legacySubjectCount == importedSubjectCount
        && legacyTopicCount == importedTopicCount;
  }
}
