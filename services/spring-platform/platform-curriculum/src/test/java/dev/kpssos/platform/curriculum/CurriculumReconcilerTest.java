package dev.kpssos.platform.curriculum;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** Pure unit tests for node-for-node reconciliation (no I/O, no DB). */
class CurriculumReconcilerTest {

  private static final CanonicalJsonCurriculumSource REAL_SOURCE =
      new CanonicalJsonCurriculumSource(new com.fasterxml.jackson.databind.ObjectMapper());

  @Test
  void a_faithful_import_of_the_synthetic_source_reconciles_node_for_node() {
    LegacyCurriculumSource.LegacyCurriculumTree legacy = new SyntheticLegacyCurriculumSource().load();
    CurriculumVersion imported = buildFaithfully(legacy);

    CurriculumReconciliationReport report = CurriculumReconciler.reconcile(imported, legacy);

    assertThat(report.isNodeForNodeMatch()).isTrue();
    assertThat(report.mismatches()).isEmpty();
    assertThat(report.legacySubjectCount()).isEqualTo(2);
    assertThat(report.importedSubjectCount()).isEqualTo(2);
    assertThat(report.legacyTopicCount()).isEqualTo(3);
    assertThat(report.importedTopicCount()).isEqualTo(3);
  }

  @Test
  void the_real_canonical_source_reconciles_node_for_node_against_its_own_faithful_import() {
    LegacyCurriculumSource.LegacyCurriculumTree legacy = REAL_SOURCE.load();
    CurriculumVersion imported = buildFaithfully(legacy);

    CurriculumReconciliationReport report = CurriculumReconciler.reconcile(imported, legacy);

    assertThat(report.isNodeForNodeMatch()).isTrue();
    assertThat(report.legacySubjectCount()).isEqualTo(6);
    assertThat(report.legacyTopicCount()).isEqualTo(104);
  }

  @Test
  void a_renamed_subject_is_reported_as_a_mismatch_not_silently_accepted() {
    LegacyCurriculumSource.LegacyCurriculumTree legacy = new SyntheticLegacyCurriculumSource().load();
    CurriculumVersion imported = buildFaithfully(legacy);
    CurriculumVersion tampered = renameFirstSubject(imported, "Renamed Subject");

    CurriculumReconciliationReport report = CurriculumReconciler.reconcile(tampered, legacy);

    assertThat(report.isNodeForNodeMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("name mismatch"));
  }

  @Test
  void a_missing_topic_is_reported_as_a_count_and_identity_mismatch() {
    LegacyCurriculumSource.LegacyCurriculumTree legacy = new SyntheticLegacyCurriculumSource().load();
    CurriculumVersion imported = buildFaithfully(legacy);
    CurriculumVersion missingTopic = dropFirstTopicOfFirstSubject(imported);

    CurriculumReconciliationReport report = CurriculumReconciler.reconcile(missingTopic, legacy);

    assertThat(report.isNodeForNodeMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("topic count mismatch"));
  }

  @Test
  void the_ownership_split_fields_are_explicitly_named_never_reported_as_unexplained_missing() {
    LegacyCurriculumSource.LegacyCurriculumTree legacy = new SyntheticLegacyCurriculumSource().load();
    CurriculumVersion imported = buildFaithfully(legacy);

    CurriculumReconciliationReport report = CurriculumReconciler.reconcile(imported, legacy);

    assertThat(report.ownershipSplitFields()).contains("category", "exam_question_count");
    // and none of those field names ever appear inside a mismatch message
    assertThat(report.mismatches()).noneMatch(m -> m.contains("category") || m.contains("exam_question_count"));
  }

  // --- helpers ---------------------------------------------------------------

  private static CurriculumVersion buildFaithfully(LegacyCurriculumSource.LegacyCurriculumTree legacy) {
    return new CurriculumPublicationService(
            new NoopRepository(), () -> legacy)
        .buildFromLegacySource();
  }

  private static CurriculumVersion renameFirstSubject(CurriculumVersion version, String newName) {
    List<CurriculumSubject> subjects = new java.util.ArrayList<>(version.subjects());
    CurriculumSubject first = subjects.get(0);
    subjects.set(0, new CurriculumSubject(first.id(), first.curriculumVersionId(), first.legacySubjectId(), newName, first.order(), first.topics()));
    return new CurriculumVersion(version.id(), version.publishedAt(), subjects);
  }

  private static CurriculumVersion dropFirstTopicOfFirstSubject(CurriculumVersion version) {
    List<CurriculumSubject> subjects = new java.util.ArrayList<>(version.subjects());
    CurriculumSubject first = subjects.get(0);
    List<CurriculumTopic> topics = new java.util.ArrayList<>(first.topics());
    topics.remove(0);
    subjects.set(0, new CurriculumSubject(first.id(), first.curriculumVersionId(), first.legacySubjectId(), first.name(), first.order(), topics));
    return new CurriculumVersion(version.id(), version.publishedAt(), subjects);
  }

  /** A repository that is never actually invoked by these pure-build tests. */
  private static final class NoopRepository implements CurriculumRegistryRepository {
    @Override
    public java.util.Optional<CurriculumVersion> findById(java.util.UUID id) {
      throw new UnsupportedOperationException("not used by buildFromLegacySource()");
    }

    @Override
    public void publish(CurriculumVersion version, dev.kpssos.platform.foundation.outbox.OutboxEnvelope publishedEvent) {
      throw new UnsupportedOperationException("not used by buildFromLegacySource()");
    }
  }
}
