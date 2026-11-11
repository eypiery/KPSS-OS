package dev.kpssos.platform.app.bootstrap;

import dev.kpssos.platform.curriculum.CurriculumReconciliationReport;
import dev.kpssos.platform.examcatalog.ExamCatalogReconciliationReport;
import dev.kpssos.platform.preparation.BaselineMigrationResult;
import dev.kpssos.platform.preparation.PreparationReconciliationReport;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * The outcome of one {@link LocalBootstrapCommand} run: the published curriculum / exam versions, the baseline migration
 * result and the three reconciliation reports. {@link #clean()} is true only when every reconciliation is an exact match
 * and the migration completed. {@link #lines()} renders it for a terminal: counts and version ids only — no learner id
 * (the Preparation report's own mismatches carry abbreviated ids only).
 */
public record LocalBootstrapReport(
    String curriculumSource,
    UUID curriculumVersionId,
    CurriculumReconciliationReport curriculumReconciliation,
    int legacyTopicIdsMapped,
    UUID examVersionId,
    ExamCatalogReconciliationReport examReconciliation,
    BaselineMigrationResult baselineMigration,
    PreparationReconciliationReport preparationReconciliation) {

  public boolean clean() {
    return curriculumReconciliation.isNodeForNodeMatch()
        && examReconciliation.isExactMatch()
        && baselineMigration.completed()
        && preparationReconciliation.isExactMatch();
  }

  public List<String> lines() {
    List<String> out = new ArrayList<>();
    out.add("KPSS-OS local bootstrap — " + (clean() ? "CLEAN" : "NOT CLEAN"));
    out.add("  curriculum (" + curriculumSource + ") version " + curriculumVersionId
        + ": subjects " + curriculumReconciliation.importedSubjectCount() + "/" + curriculumReconciliation.legacySubjectCount()
        + ", topics " + curriculumReconciliation.importedTopicCount() + "/" + curriculumReconciliation.legacyTopicCount()
        + ", node-for-node " + curriculumReconciliation.isNodeForNodeMatch()
        + ", legacy topic ids mapped " + legacyTopicIdsMapped);
    curriculumReconciliation.mismatches().forEach(m -> out.add("    mismatch: " + m));
    out.add("  exam version " + examVersionId + ": exact match " + examReconciliation.isExactMatch());
    examReconciliation.mismatches().forEach(m -> out.add("    mismatch: " + m));
    out.add("  baseline migration: processed " + baselineMigration.learnersProcessed()
        + ", created " + baselineMigration.created()
        + ", already migrated " + baselineMigration.alreadyMigrated()
        + ", pointers repaired " + baselineMigration.pointersRepaired()
        + ", completed " + baselineMigration.completed());
    out.add("  preparation reconciliation: confirmed learners " + preparationReconciliation.confirmedLearners()
        + ", migrated baselines " + preparationReconciliation.migratedBaselineCount()
        + ", exact match " + preparationReconciliation.isExactMatch());
    preparationReconciliation.mismatches().forEach(m -> out.add("    mismatch: " + m));
    return out;
  }
}
