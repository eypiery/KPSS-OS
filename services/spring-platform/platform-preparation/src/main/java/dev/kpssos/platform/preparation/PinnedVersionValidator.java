package dev.kpssos.platform.preparation;

import java.util.Set;
import java.util.UUID;

/**
 * Validates that a user-created Preparation pins versions that actually exist (the accepted
 * {@code CreatePreparation} contract: "Must reference an already-published ExamVersion" /
 * "CurriculumVersion"; PLATFORM_ARCHITECTURE §FTA8 "validated once, synchronously").
 *
 * <p>Preparation must not query Exam Catalog / Curriculum Registry (§M13 / §M28), so this is a
 * PORT. The default ({@link #configured}) is FAIL-CLOSED: it accepts only explicitly configured
 * ids — in W3-D, the single accepted KPSS baseline pair. A later slice that has a neutral
 * cross-context transport supplies a real implementation; nothing here changes.
 */
public interface PinnedVersionValidator {

  /** @throws UnpinnableVersionException when either version is not a known, published version */
  void requireKnown(UUID examVersionId, UUID curriculumVersionId);

  /** A fail-closed validator over an explicit allow-list of ids. */
  static PinnedVersionValidator configured(Set<UUID> examVersionIds, Set<UUID> curriculumVersionIds) {
    Set<UUID> exams = Set.copyOf(examVersionIds);
    Set<UUID> curricula = Set.copyOf(curriculumVersionIds);
    return (examVersionId, curriculumVersionId) -> {
      if (!exams.contains(examVersionId)) {
        throw new UnpinnableVersionException("examVersionId " + examVersionId + " is not a known published ExamVersion");
      }
      if (!curricula.contains(curriculumVersionId)) {
        throw new UnpinnableVersionException(
            "curriculumVersionId " + curriculumVersionId + " is not a known published CurriculumVersion");
      }
    };
  }

  /** The default: only the accepted baseline pair is pinnable. */
  static PinnedVersionValidator forBaseline(BaselineTarget target) {
    return configured(Set.of(target.examVersionId()), Set.of(target.curriculumVersionId()));
  }
}
