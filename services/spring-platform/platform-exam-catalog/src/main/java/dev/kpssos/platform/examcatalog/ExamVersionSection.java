package dev.kpssos.platform.examcatalog;

import java.util.UUID;

/**
 * One section of an {@link ExamVersion}'s layout — the exam-version-owned data legacy {@code
 * subjects} rows currently carry (MIGRATION_ROADMAP §M13.1: {@code exam_question_count}, {@code
 * category}, {@code sortOrder} all relocate here, never to Curriculum Registry).
 *
 * <p>Field-for-field the persistence-side mirror of the accepted W3-A neutral contract {@code
 * ExamVersionSection} ({@code contracts/schema/shared/exam-catalog.v1.json}) — no {@code id}
 * field of its own (the contract defines none); {@code curriculumSubjectId} is an ID-ONLY
 * cross-context reference, never a database foreign key (§M13 datastore ownership).
 */
public record ExamVersionSection(UUID curriculumSubjectId, int questionCount, String categoryGroup, int order) {

  public ExamVersionSection {
    if (curriculumSubjectId == null) throw new IllegalArgumentException("curriculumSubjectId is required");
    if (questionCount < 1) throw new IllegalArgumentException("questionCount must be >= 1");
    if (categoryGroup == null || categoryGroup.isBlank()) {
      throw new IllegalArgumentException("categoryGroup is required");
    }
    if (order < 0) throw new IllegalArgumentException("order must not be negative");
  }
}
