package dev.kpssos.platform.curriculum;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Node-for-node reconciliation between an imported {@link CurriculumVersion} and the {@link
 * LegacyCurriculumSource} tree it was built from (MIGRATION_ROADMAP §M13.2). Pure / stateless —
 * no I/O, no database.
 */
public final class CurriculumReconciler {

  /**
   * Fields §M13.1 explicitly relocates to {@code ExamVersion} (Exam Catalog) — deliberately NOT
   * compared here. Their absence from {@link CurriculumReconciliationReport#mismatches()} is
   * this documented ownership split, never an unexplained gap.
   */
  public static final List<String> OWNERSHIP_SPLIT_FIELDS =
      List.of("category", "exam_question_count", "color");

  private CurriculumReconciler() {}

  /**
   * Node-for-node reconciliation against a LOCAL Core snapshot (Wave 3 gap S4): the tree
   * comparison of {@link #reconcile}, PLUS every Core row the exporter could not resolve to a
   * canonical key, reported as a mismatch and counted on the legacy side — an unmapped Core node
   * can never silently drop out of the comparison.
   */
  public static CurriculumReconciliationReport reconcileSnapshot(CurriculumVersion imported, SnapshotLegacyCurriculumSource snapshot) {
    LegacyCurriculumSource.LegacyCurriculumTree tree = snapshot.load();
    CurriculumReconciliationReport base = reconcile(imported, tree);
    List<String> unresolved = snapshot.unresolvedNodes();
    if (unresolved.isEmpty()) {
      return base;
    }
    List<String> mismatches = new ArrayList<>(base.mismatches());
    mismatches.addAll(unresolved);
    long unresolvedSubjects = unresolved.stream().filter(m -> m.startsWith("legacy subject")).count();
    long unresolvedTopics = unresolved.size() - unresolvedSubjects;
    return new CurriculumReconciliationReport(
        base.legacySubjectCount() + (int) unresolvedSubjects,
        base.importedSubjectCount(),
        base.legacyTopicCount() + (int) unresolvedTopics,
        base.importedTopicCount(),
        mismatches,
        base.ownershipSplitFields());
  }

  public static CurriculumReconciliationReport reconcile(
      CurriculumVersion imported, LegacyCurriculumSource.LegacyCurriculumTree legacy) {
    List<String> mismatches = new ArrayList<>();

    int legacySubjectCount = legacy.subjects().size();
    int importedSubjectCount = imported.subjects().size();
    if (legacySubjectCount != importedSubjectCount) {
      mismatches.add("subject count: legacy=" + legacySubjectCount + " imported=" + importedSubjectCount);
    }

    int legacyTopicCount = 0;
    int importedTopicCount = 0;

    for (LegacyCurriculumSource.LegacySubject legacySubject : legacy.subjects()) {
      legacyTopicCount += legacySubject.topics().size();
      UUID expectedSubjectId =
          CurriculumIdentity.subjectId(legacy.curriculumVersionMarker(), legacySubject.key());
      CurriculumSubject importedSubject =
          imported.subjects().stream().filter(s -> s.id().equals(expectedSubjectId)).findFirst().orElse(null);

      if (importedSubject == null) {
        mismatches.add("subject '" + legacySubject.key() + "': no imported subject with the expected deterministic id");
        continue;
      }
      if (!importedSubject.name().equals(legacySubject.name())) {
        mismatches.add(
            "subject '" + legacySubject.key() + "': name mismatch legacy='" + legacySubject.name()
                + "' imported='" + importedSubject.name() + "'");
      }
      if (importedSubject.order() != legacySubject.sortOrder()) {
        mismatches.add(
            "subject '" + legacySubject.key() + "': order mismatch legacy=" + legacySubject.sortOrder()
                + " imported=" + importedSubject.order());
      }
      if (importedSubject.topics().size() != legacySubject.topics().size()) {
        mismatches.add(
            "subject '" + legacySubject.key() + "': topic count mismatch legacy=" + legacySubject.topics().size()
                + " imported=" + importedSubject.topics().size());
      }

      for (LegacyCurriculumSource.LegacyTopic legacyTopic : legacySubject.topics()) {
        UUID expectedTopicId =
            CurriculumIdentity.topicId(legacy.curriculumVersionMarker(), legacySubject.key(), legacyTopic.key());
        CurriculumTopic importedTopic =
            importedSubject.topics().stream().filter(t -> t.id().equals(expectedTopicId)).findFirst().orElse(null);
        if (importedTopic == null) {
          mismatches.add(
              "topic '" + legacySubject.key() + "/" + legacyTopic.key()
                  + "': no imported topic with the expected deterministic id");
          continue;
        }
        if (!importedTopic.name().equals(legacyTopic.name())) {
          mismatches.add(
              "topic '" + legacySubject.key() + "/" + legacyTopic.key() + "': name mismatch legacy='"
                  + legacyTopic.name() + "' imported='" + importedTopic.name() + "'");
        }
        if (importedTopic.order() != legacyTopic.sortOrder()) {
          mismatches.add(
              "topic '" + legacySubject.key() + "/" + legacyTopic.key() + "': order mismatch legacy="
                  + legacyTopic.sortOrder() + " imported=" + importedTopic.order());
        }
        // Legacy provenance is compared only when BOTH sides carry it (the canonical-JSON import
        // honestly carries none); two different known ids are a real mismatch, never ignored.
        if (legacyTopic.legacyTopicId() != null
            && importedTopic.legacyTopicId() != null
            && !legacyTopic.legacyTopicId().equals(importedTopic.legacyTopicId())) {
          mismatches.add("topic '" + legacySubject.key() + "/" + legacyTopic.key() + "': legacy topic id mismatch");
        }
      }

      // Reverse pass (Wave 3 gap S4): an imported topic the legacy tree does not have is an EXTRA
      // node, reported by identity — not only as a count difference.
      for (CurriculumTopic importedTopic : importedSubject.topics()) {
        boolean known =
            legacySubject.topics().stream()
                .anyMatch(
                    t -> CurriculumIdentity.topicId(legacy.curriculumVersionMarker(), legacySubject.key(), t.key())
                        .equals(importedTopic.id()));
        if (!known) {
          mismatches.add(
              "topic '" + legacySubject.key() + "/" + importedTopic.name()
                  + "': imported topic has no counterpart in the legacy tree");
        }
      }
    }

    for (CurriculumSubject importedSubject : imported.subjects()) {
      importedTopicCount += importedSubject.topics().size();
      boolean known =
          legacy.subjects().stream()
              .anyMatch(
                  s -> CurriculumIdentity.subjectId(legacy.curriculumVersionMarker(), s.key()).equals(importedSubject.id()));
      if (!known) {
        mismatches.add("subject '" + importedSubject.name() + "': imported subject has no counterpart in the legacy tree");
      }
    }

    return new CurriculumReconciliationReport(
        legacySubjectCount, importedSubjectCount, legacyTopicCount, importedTopicCount, mismatches, OWNERSHIP_SPLIT_FIELDS);
  }
}
