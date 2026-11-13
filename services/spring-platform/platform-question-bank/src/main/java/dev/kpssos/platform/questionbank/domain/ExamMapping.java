package dev.kpssos.platform.questionbank.domain;

import java.util.Comparator;
import java.util.Objects;
import java.util.UUID;

/**
 * One ID-only exam mapping (V017 {@code question_exam_mapping}; brief C14 — there is no section
 * key): an ExamVersion id and one of its {@code sections[].curriculumSubjectId}. Plain UUIDs, never
 * foreign keys; validated through the Exam Catalog query at submit and at publish.
 *
 * <p>Canonical order: ascending by the lowercase text of {@code examVersionId}, then {@code
 * curriculumSubjectId} (the contract ascending rule — UTF-16 text order, which is {@link
 * String#compareTo} on the ASCII UUID text).
 */
public record ExamMapping(UUID examVersionId, UUID curriculumSubjectId) {

  public static final Comparator<ExamMapping> CANONICAL_ORDER =
      Comparator.comparing((ExamMapping m) -> m.examVersionId().toString()).thenComparing(m -> m.curriculumSubjectId().toString());

  public ExamMapping {
    Objects.requireNonNull(examVersionId, "examVersionId");
    Objects.requireNonNull(curriculumSubjectId, "curriculumSubjectId");
  }
}
