package dev.kpssos.platform.examcatalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Pure unit tests for node-for-node (section-level) reconciliation (no I/O, no DB). */
class ExamCatalogReconcilerTest {

  private static final CanonicalKpssExamSource REAL_SOURCE = new CanonicalKpssExamSource(new ObjectMapper());

  @Test
  void a_faithful_import_of_the_synthetic_source_reconciles_exactly() {
    KpssExamSource.KpssExamBaseline baseline = new SyntheticKpssExamSource().load();
    ExamVersion imported = buildFaithfully(baseline);

    ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(imported, baseline);

    assertThat(report.isExactMatch()).isTrue();
    assertThat(report.mismatches()).isEmpty();
    assertThat(report.sourceSectionCount()).isEqualTo(2);
    assertThat(report.importedSectionCount()).isEqualTo(2);
    assertThat(report.sourceTotalQuestionCount()).isEqualTo(60);
    assertThat(report.importedTotalQuestionCount()).isEqualTo(60);
  }

  @Test
  void the_real_kpss_source_reconciles_exactly_against_its_own_faithful_import() {
    KpssExamSource.KpssExamBaseline baseline = REAL_SOURCE.load();
    ExamVersion imported = buildFaithfully(baseline);

    ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(imported, baseline);

    assertThat(report.isExactMatch()).isTrue();
    assertThat(report.sourceSectionCount()).isEqualTo(6);
    assertThat(report.sourceTotalQuestionCount()).isEqualTo(120);
  }

  @Test
  void a_wrong_question_count_is_reported_as_a_mismatch_not_silently_accepted() {
    KpssExamSource.KpssExamBaseline baseline = new SyntheticKpssExamSource().load();
    ExamVersion imported = buildFaithfully(baseline);
    ExamVersion tampered = withTamperedQuestionCount(imported, 999);

    ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(tampered, baseline);

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("questionCount mismatch"));
  }

  @Test
  void a_missing_section_is_reported_as_a_count_and_identity_mismatch() {
    KpssExamSource.KpssExamBaseline baseline = new SyntheticKpssExamSource().load();
    ExamVersion imported = buildFaithfully(baseline);
    ExamVersion missingSection = new ExamVersion(imported.id(), imported.examDefinitionId(), imported.publishedAt(), List.of(imported.sections().get(0)));

    ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(missingSection, baseline);

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("section count"));
  }

  @Test
  void a_wrong_category_group_is_reported() {
    KpssExamSource.KpssExamBaseline baseline = new SyntheticKpssExamSource().load();
    ExamVersion imported = buildFaithfully(baseline);
    ExamVersionSection first = imported.sections().get(0);
    ExamVersion tampered = replaceSection(imported, 0, new ExamVersionSection(first.curriculumSubjectId(), first.questionCount(), "zz", first.order()));

    ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(tampered, baseline);

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("categoryGroup mismatch"));
  }

  @Test
  void a_wrong_section_order_is_reported() {
    KpssExamSource.KpssExamBaseline baseline = new SyntheticKpssExamSource().load();
    ExamVersion imported = buildFaithfully(baseline);
    ExamVersionSection first = imported.sections().get(0);
    ExamVersion tampered = replaceSection(imported, 0, new ExamVersionSection(first.curriculumSubjectId(), first.questionCount(), first.categoryGroup(), 99));

    ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(tampered, baseline);

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("order mismatch"));
  }

  @Test
  void a_duplicated_imported_section_is_reported_as_duplicate_and_as_a_missing_subject() {
    KpssExamSource.KpssExamBaseline baseline = new SyntheticKpssExamSource().load();
    ExamVersion imported = buildFaithfully(baseline);
    // second section replaced by a copy of the first: same subject id AND same order, same count
    ExamVersion duplicated = replaceSection(imported, 1, imported.sections().get(0));

    ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(duplicated, baseline);

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("imported: duplicate section for curriculumSubjectId"));
    assertThat(report.mismatches()).anyMatch(m -> m.contains("imported: duplicate section order"));
    assertThat(report.mismatches()).anyMatch(m -> m.contains("no imported section with the expected curriculumSubjectId"));
  }

  @Test
  void an_unexpected_extra_imported_subject_is_reported_even_when_the_counts_line_up() {
    KpssExamSource.KpssExamBaseline baseline = new SyntheticKpssExamSource().load();
    ExamVersion imported = buildFaithfully(baseline);
    ExamVersionSection second = imported.sections().get(1);
    // same count of sections, but the second one points at a subject the source never described
    ExamVersion swapped =
        replaceSection(
            imported, 1, new ExamVersionSection(java.util.UUID.randomUUID(), second.questionCount(), second.categoryGroup(), second.order()));

    ExamCatalogReconciliationReport report = ExamCatalogReconciler.reconcile(swapped, baseline);

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("unexpected section"));
    assertThat(report.mismatches()).anyMatch(m -> m.contains("no imported section with the expected curriculumSubjectId"));
  }

  @Test
  void a_non_deterministic_definition_or_version_id_is_reported() {
    KpssExamSource.KpssExamBaseline baseline = new SyntheticKpssExamSource().load();
    ExamVersion imported = buildFaithfully(baseline);

    ExamVersion wrongVersionId = new ExamVersion(java.util.UUID.randomUUID(), imported.examDefinitionId(), imported.publishedAt(), imported.sections());
    assertThat(ExamCatalogReconciler.reconcile(wrongVersionId, baseline).mismatches()).anyMatch(m -> m.startsWith("examVersionId:"));

    ExamVersion wrongDefinitionId = new ExamVersion(imported.id(), java.util.UUID.randomUUID(), imported.publishedAt(), imported.sections());
    assertThat(ExamCatalogReconciler.reconcile(wrongDefinitionId, baseline).mismatches()).anyMatch(m -> m.startsWith("examDefinitionId:"));
  }

  @Test
  void a_faithful_import_carries_the_deterministic_ids_so_the_id_checks_pass() {
    KpssExamSource.KpssExamBaseline baseline = REAL_SOURCE.load();
    ExamVersion imported = buildFaithfully(baseline);

    assertThat(imported.examDefinitionId()).isEqualTo(java.util.UUID.fromString("6f6d01e7-cc04-3428-bc84-86299b03c161"));
    assertThat(imported.id()).isEqualTo(java.util.UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f"));
    assertThat(ExamCatalogReconciler.reconcile(imported, baseline).mismatches()).isEmpty();
  }

  // --- helpers ---------------------------------------------------------------

  private static ExamVersion replaceSection(ExamVersion version, int index, ExamVersionSection replacement) {
    List<ExamVersionSection> sections = new ArrayList<>(version.sections());
    sections.set(index, replacement);
    return new ExamVersion(version.id(), version.examDefinitionId(), version.publishedAt(), sections);
  }

  private static ExamVersion buildFaithfully(KpssExamSource.KpssExamBaseline baseline) {
    return new ExamCatalogPublicationService(new NoopRepository(), () -> baseline).buildVersionFromExamSource();
  }

  private static ExamVersion withTamperedQuestionCount(ExamVersion version, int newCount) {
    List<ExamVersionSection> sections = new ArrayList<>(version.sections());
    ExamVersionSection first = sections.get(0);
    sections.set(0, new ExamVersionSection(first.curriculumSubjectId(), newCount, first.categoryGroup(), first.order()));
    return new ExamVersion(version.id(), version.examDefinitionId(), version.publishedAt(), sections);
  }

  /** A repository that is never actually invoked by these pure-build tests. */
  private static final class NoopRepository implements ExamCatalogRepository {
    @Override
    public java.util.Optional<ExamDefinition> findDefinitionById(java.util.UUID id) {
      throw new UnsupportedOperationException("not used by buildVersionFromExamSource()");
    }

    @Override
    public java.util.Optional<ExamVersion> findVersionById(java.util.UUID id) {
      throw new UnsupportedOperationException("not used by buildVersionFromExamSource()");
    }

    @Override
    public void publish(ExamDefinition definition, ExamVersion version, dev.kpssos.platform.foundation.outbox.OutboxEnvelope publishedEvent) {
      throw new UnsupportedOperationException("not used by buildVersionFromExamSource()");
    }
  }
}
