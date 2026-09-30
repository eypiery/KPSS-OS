package dev.kpssos.platform.examcatalog;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * A published, immutable exam version (MIGRATION_ROADMAP §M13: "immutable publish: ...
 * ExamVersion pinned"). No draft state is represented — existence of a value means it is
 * published (mirrors the accepted W3-A neutral contract {@code ExamVersion},
 * {@code contracts/schema/shared/exam-catalog.v1.json}, field-for-field: {@code id}, {@code
 * examDefinitionId}, {@code publishedAt}, {@code sections} — no {@code curriculumVersionId} at
 * this level; that contract was never defined at ExamVersion granularity, only per-section via
 * {@link ExamVersionSection#curriculumSubjectId()}).
 *
 * <p>A future exam change creates a NEW {@code ExamVersion} — this type, and the persistence
 * layer behind it, never expose an update path (§M13.2).
 */
public record ExamVersion(UUID id, UUID examDefinitionId, Instant publishedAt, List<ExamVersionSection> sections) {

  public ExamVersion {
    if (id == null) throw new IllegalArgumentException("id is required");
    if (examDefinitionId == null) throw new IllegalArgumentException("examDefinitionId is required");
    if (publishedAt == null) throw new IllegalArgumentException("publishedAt is required");
    if (sections == null || sections.isEmpty()) {
      throw new IllegalArgumentException("sections must be non-empty");
    }
    sections = List.copyOf(sections);
  }
}
