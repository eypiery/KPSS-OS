package dev.kpssos.platform.curriculum;

import java.util.List;
import java.util.UUID;

/**
 * One subject within a {@link CurriculumVersion}. Immutable once its parent version is
 * published (MIGRATION_ROADMAP §M13.2).
 *
 * <p>Carries NO {@code questionCount} / {@code category} / exam-section-ordering field — §M13.1
 * assigns those to {@code ExamVersion} (Exam Catalog), never to Curriculum Registry. This type
 * mirrors the accepted W3-A neutral contract {@code CurriculumSubject}
 * ({@code contracts/schema/shared/curriculum.v1.json}) field-for-field.
 */
public record CurriculumSubject(
    UUID id,
    UUID curriculumVersionId,
    UUID legacySubjectId,
    String name,
    int order,
    List<CurriculumTopic> topics) {

  public CurriculumSubject {
    if (id == null) throw new IllegalArgumentException("id is required");
    if (curriculumVersionId == null) throw new IllegalArgumentException("curriculumVersionId is required");
    if (name == null || name.isBlank()) throw new IllegalArgumentException("name is required");
    if (order < 0) throw new IllegalArgumentException("order must not be negative");
    topics = topics == null ? List.of() : List.copyOf(topics);
  }
}
