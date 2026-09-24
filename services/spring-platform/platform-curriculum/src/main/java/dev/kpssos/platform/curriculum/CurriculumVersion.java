package dev.kpssos.platform.curriculum;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * A published, immutable curriculum version (MIGRATION_ROADMAP §M13: "immutable publish:
 * CurriculumVersion v1"). No draft state is represented — existence of a value means it is
 * published (mirrors the accepted W3-A neutral contract {@code CurriculumVersion},
 * {@code contracts/schema/shared/curriculum.v1.json}, field-for-field).
 *
 * <p>A future curriculum change creates a NEW {@code CurriculumVersion} — this type, and the
 * persistence layer behind it, never expose an update path (§M13.2).
 */
public record CurriculumVersion(UUID id, Instant publishedAt, List<CurriculumSubject> subjects) {

  public CurriculumVersion {
    if (id == null) throw new IllegalArgumentException("id is required");
    if (publishedAt == null) throw new IllegalArgumentException("publishedAt is required");
    if (subjects == null || subjects.isEmpty()) {
      throw new IllegalArgumentException("subjects must be non-empty");
    }
    subjects = List.copyOf(subjects);
  }
}
