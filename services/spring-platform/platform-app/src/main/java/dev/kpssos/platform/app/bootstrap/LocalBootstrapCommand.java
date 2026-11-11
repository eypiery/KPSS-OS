package dev.kpssos.platform.app.bootstrap;

import dev.kpssos.platform.curriculum.CurriculumLegacyIdMap;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.CurriculumReconciler;
import dev.kpssos.platform.curriculum.CurriculumReconciliationReport;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import dev.kpssos.platform.curriculum.LegacyCurriculumSource;
import dev.kpssos.platform.curriculum.SnapshotLegacyCurriculumSource;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.examcatalog.ExamCatalogReconciler;
import dev.kpssos.platform.examcatalog.ExamCatalogReconciliationReport;
import dev.kpssos.platform.examcatalog.ExamVersion;
import dev.kpssos.platform.examcatalog.KpssExamSource;
import dev.kpssos.platform.foundation.NonProductionEnvironments;
import dev.kpssos.platform.preparation.BaselineMigrationResult;
import dev.kpssos.platform.preparation.BaselineMigrationService;
import dev.kpssos.platform.preparation.LegacyLearnerSource;
import dev.kpssos.platform.preparation.PreparationReconciliationReport;
import dev.kpssos.platform.preparation.PreparationReconciliationService;
import java.util.Objects;

/**
 * The LOCAL Wave 3 bootstrap (Wave 3 gap S1): publish the KPSS CurriculumVersion v1 → publish the KPSS ExamVersion v1 →
 * run the Preparation baseline migration over the legacy learner source → run ALL THREE reconcilers, and return one
 * report. Every step is the accepted, idempotent domain service — a second run publishes nothing new, creates no
 * second baseline and yields the same clean report.
 *
 * <p><b>Production fence.</b> {@link #run} refuses unless {@code kpss.platform.environment} is on the strict
 * non-production allowlist ({@link NonProductionEnvironments}: an unknown, blank or misspelled environment is treated
 * as production). The refusal happens BEFORE any source is read or anything is written. (The wiring is also absent in
 * production: see {@link LocalBootstrapEnabledCondition}.) It is local / disposable-data tooling under §M8.1
 * DEV_READY — never a production backfill, which stays an EXTERNAL, separately certified gate.
 *
 * <p>Not an HTTP route: nothing in the web layer can reach this class.
 */
public final class LocalBootstrapCommand {

  private final String environment;
  private final String curriculumSourceName;
  private final CurriculumPublicationService curriculumPublication;
  private final LegacyCurriculumSource curriculumSource;
  private final ExamCatalogPublicationService examPublication;
  private final KpssExamSource examSource;
  private final BaselineMigrationService baselineMigration;
  private final PreparationReconciliationService preparationReconciliation;
  private final LegacyLearnerSource learnerSource;
  private final int batchSize;

  public LocalBootstrapCommand(
      String environment,
      String curriculumSourceName,
      CurriculumPublicationService curriculumPublication,
      LegacyCurriculumSource curriculumSource,
      ExamCatalogPublicationService examPublication,
      KpssExamSource examSource,
      BaselineMigrationService baselineMigration,
      PreparationReconciliationService preparationReconciliation,
      LegacyLearnerSource learnerSource,
      int batchSize) {
    this.environment = environment;
    this.curriculumSourceName = Objects.requireNonNull(curriculumSourceName);
    this.curriculumPublication = Objects.requireNonNull(curriculumPublication);
    this.curriculumSource = Objects.requireNonNull(curriculumSource);
    this.examPublication = Objects.requireNonNull(examPublication);
    this.examSource = Objects.requireNonNull(examSource);
    this.baselineMigration = Objects.requireNonNull(baselineMigration);
    this.preparationReconciliation = Objects.requireNonNull(preparationReconciliation);
    this.learnerSource = Objects.requireNonNull(learnerSource);
    if (batchSize < 1 || batchSize > BaselineMigrationService.MAX_BATCH_SIZE) {
      throw new IllegalArgumentException("batchSize must be between 1 and " + BaselineMigrationService.MAX_BATCH_SIZE);
    }
    this.batchSize = batchSize;
  }

  /**
   * @param correlationId the root lineage id stamped on the publication events (a strict LineageId)
   * @throws LocalBootstrapRefusedException outside the non-production allowlist — before anything happens
   */
  public LocalBootstrapReport run(String correlationId) {
    if (!NonProductionEnvironments.isAllowed(environment)) {
      throw new LocalBootstrapRefusedException(
          "the local bootstrap runs only in an explicitly non-production environment " + NonProductionEnvironments.allowed());
    }

    CurriculumVersion curriculum = curriculumPublication.importFromLegacySource(correlationId);
    CurriculumReconciliationReport curriculumReport;
    int legacyIdsMapped = 0;
    if (curriculumSource instanceof SnapshotLegacyCurriculumSource snapshot) {
      curriculumReport = CurriculumReconciler.reconcileSnapshot(curriculum, snapshot);
      legacyIdsMapped = CurriculumLegacyIdMap.build(curriculum, snapshot.load()).size();
    } else {
      curriculumReport = CurriculumReconciler.reconcile(curriculum, curriculumSource.load());
    }

    ExamVersion exam = examPublication.importFromExamSource(correlationId);
    ExamCatalogReconciliationReport examReport = ExamCatalogReconciler.reconcile(exam, examSource.load());

    BaselineMigrationResult migration = baselineMigration.run(learnerSource, batchSize);
    PreparationReconciliationReport preparationReport = preparationReconciliation.reconcile(learnerSource, batchSize);

    return new LocalBootstrapReport(
        curriculumSourceName, curriculum.id(), curriculumReport, legacyIdsMapped, exam.id(), examReport, migration, preparationReport);
  }
}
