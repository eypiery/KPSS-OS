package dev.kpssos.platform.assessment.backfill;

import java.util.Optional;
import java.util.UUID;

/**
 * Legacy subject / topic id resolution for historical results (WAVE9_EXECUTION_BRIEF D-W9-4): through the pinned
 * Curriculum v1 {@code legacy_subject_id} / {@code legacy_topic_id} columns only. An id that does not resolve is kept
 * verbatim as {@code UNMAPPED}; nothing is guessed and nothing is folded to concepts. The composition root builds the
 * real map from {@code CurriculumRegistryRepository.findById(KPSS_V1.curriculumVersionId)}.
 */
public interface LegacyCurriculumMapping {

  /** The curriculum subject whose {@code legacy_subject_id} is exactly {@code legacySubjectId}, if any. */
  Optional<UUID> curriculumSubjectId(String legacySubjectId);

  /** The curriculum topic whose {@code legacy_topic_id} is exactly {@code legacyTopicId}, if any. */
  Optional<UUID> curriculumTopicId(String legacyTopicId);
}
