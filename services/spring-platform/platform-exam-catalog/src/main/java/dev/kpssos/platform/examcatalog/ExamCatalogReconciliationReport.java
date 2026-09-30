package dev.kpssos.platform.examcatalog;

import java.util.List;

/**
 * The result of comparing an imported {@link ExamVersion} against the {@link KpssExamSource}
 * baseline it was built from (MIGRATION_ROADMAP §M13.2). Compares EXAM-CATALOG-OWNED semantics
 * only ({@code questionCount}, {@code categoryGroup}, {@code order}, section identity) — topic
 * hierarchy is Curriculum Registry's concern and is never compared here.
 */
public record ExamCatalogReconciliationReport(
    int sourceSectionCount, int importedSectionCount, int sourceTotalQuestionCount, int importedTotalQuestionCount, List<String> mismatches) {

  public ExamCatalogReconciliationReport {
    mismatches = List.copyOf(mismatches);
  }

  /** True iff every section matched exactly with no mismatches at all. */
  public boolean isExactMatch() {
    return mismatches.isEmpty()
        && sourceSectionCount == importedSectionCount
        && sourceTotalQuestionCount == importedTotalQuestionCount;
  }
}
