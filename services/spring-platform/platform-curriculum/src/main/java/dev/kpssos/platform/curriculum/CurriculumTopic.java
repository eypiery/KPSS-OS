package dev.kpssos.platform.curriculum;

import java.util.UUID;

/**
 * One topic within a {@link CurriculumSubject}, at a specific {@link CurriculumVersion}.
 * Immutable once its parent version is published (MIGRATION_ROADMAP §M13.2).
 *
 * <p>Field-for-field the persistence-side mirror of the accepted W3-A neutral contract
 * {@code CurriculumTopic} ({@code contracts/schema/shared/curriculum.v1.json}) — {@code
 * legacySubjectId} / {@code legacyTopicId} are carried exactly as that contract defines them
 * (both nullable, both present on every topic), never renamed or dropped here.
 *
 * <p>Carries NO {@code conceptId} and no Concept reference of any kind — Topic {@literal ->}
 * Concept mapping is Curriculum-Registry-governed data prepared in a LATER slice (§M13.3,
 * W3-E), and Concept identity itself remains Knowledge Engine's (Wave 5) to define.
 */
public record CurriculumTopic(
    UUID id,
    UUID curriculumSubjectId,
    UUID legacySubjectId,
    UUID legacyTopicId,
    String name,
    int order) {

  public CurriculumTopic {
    if (id == null) throw new IllegalArgumentException("id is required");
    if (curriculumSubjectId == null) throw new IllegalArgumentException("curriculumSubjectId is required");
    if (name == null || name.isBlank()) throw new IllegalArgumentException("name is required");
    if (order < 0) throw new IllegalArgumentException("order must not be negative");
  }
}
