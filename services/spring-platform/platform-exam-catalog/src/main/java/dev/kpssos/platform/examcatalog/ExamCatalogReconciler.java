package dev.kpssos.platform.examcatalog;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Reconciliation between an imported {@link ExamVersion} and the {@link KpssExamSource} baseline
 * it was built from (MIGRATION_ROADMAP §M13.2). Pure / stateless — no I/O, no database. Compares
 * EXAM-CATALOG-OWNED semantics only; topic hierarchy is Curriculum Registry's concern (§M13.1)
 * and is deliberately never compared here.
 *
 * <p>Checks: deterministic {@code examDefinitionId} / {@code examVersionId}; section count;
 * duplicate sections (by {@code curriculumSubjectId} and by {@code order}) on either side;
 * missing and unexpected sections; and per-section {@code questionCount} / {@code categoryGroup}
 * / {@code order}; plus the total question count.
 */
public final class ExamCatalogReconciler {

  private ExamCatalogReconciler() {}

  public static ExamCatalogReconciliationReport reconcile(ExamVersion imported, KpssExamSource.KpssExamBaseline baseline) {
    List<String> mismatches = new ArrayList<>();

    UUID expectedDefinitionId = ExamCatalogIdentity.examDefinitionId(baseline.examCode());
    if (!imported.examDefinitionId().equals(expectedDefinitionId)) {
      mismatches.add("examDefinitionId: expected=" + expectedDefinitionId + " imported=" + imported.examDefinitionId());
    }
    UUID expectedVersionId = ExamCatalogIdentity.examVersionId(baseline.examCode(), baseline.examVersionMarker());
    if (!imported.id().equals(expectedVersionId)) {
      mismatches.add("examVersionId: expected=" + expectedVersionId + " imported=" + imported.id());
    }

    int sourceSectionCount = baseline.sections().size();
    int importedSectionCount = imported.sections().size();
    if (sourceSectionCount != importedSectionCount) {
      mismatches.add("section count: source=" + sourceSectionCount + " imported=" + importedSectionCount);
    }

    Map<UUID, ExamVersionSection> importedBySubject = new HashMap<>();
    Set<Integer> importedOrders = new HashSet<>();
    int importedTotalQuestions = 0;
    for (ExamVersionSection section : imported.sections()) {
      importedTotalQuestions += section.questionCount();
      if (importedBySubject.putIfAbsent(section.curriculumSubjectId(), section) != null) {
        mismatches.add("imported: duplicate section for curriculumSubjectId " + section.curriculumSubjectId());
      }
      if (!importedOrders.add(section.order())) {
        mismatches.add("imported: duplicate section order " + section.order());
      }
    }

    Set<UUID> sourceSubjects = new HashSet<>();
    Set<Integer> sourceOrders = new HashSet<>();
    int sourceTotalQuestions = 0;
    for (KpssExamSource.ExamSectionInput input : baseline.sections()) {
      sourceTotalQuestions += input.questionCount();
      if (!sourceSubjects.add(input.curriculumSubjectId())) {
        mismatches.add("source: duplicate subject '" + input.subjectKey() + "' (curriculumSubjectId " + input.curriculumSubjectId() + ")");
      }
      if (!sourceOrders.add(input.sortOrder())) {
        mismatches.add("source: duplicate sortOrder " + input.sortOrder() + " at subject '" + input.subjectKey() + "'");
      }

      ExamVersionSection importedSection = importedBySubject.get(input.curriculumSubjectId());
      if (importedSection == null) {
        mismatches.add("section '" + input.subjectKey() + "': no imported section with the expected curriculumSubjectId");
        continue;
      }
      if (importedSection.questionCount() != input.questionCount()) {
        mismatches.add(
            "section '" + input.subjectKey() + "': questionCount mismatch source=" + input.questionCount()
                + " imported=" + importedSection.questionCount());
      }
      if (!importedSection.categoryGroup().equals(input.categoryGroup())) {
        mismatches.add(
            "section '" + input.subjectKey() + "': categoryGroup mismatch source='" + input.categoryGroup()
                + "' imported='" + importedSection.categoryGroup() + "'");
      }
      if (importedSection.order() != input.sortOrder()) {
        mismatches.add(
            "section '" + input.subjectKey() + "': order mismatch source=" + input.sortOrder()
                + " imported=" + importedSection.order());
      }
    }

    for (UUID importedSubject : importedBySubject.keySet()) {
      if (!sourceSubjects.contains(importedSubject)) {
        mismatches.add("imported: unexpected section for curriculumSubjectId " + importedSubject + " — not in the source baseline");
      }
    }

    if (sourceTotalQuestions != importedTotalQuestions) {
      mismatches.add("total question count: source=" + sourceTotalQuestions + " imported=" + importedTotalQuestions);
    }

    return new ExamCatalogReconciliationReport(sourceSectionCount, importedSectionCount, sourceTotalQuestions, importedTotalQuestions, mismatches);
  }
}
