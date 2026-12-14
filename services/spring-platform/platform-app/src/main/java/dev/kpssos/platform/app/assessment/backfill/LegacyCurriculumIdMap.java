package dev.kpssos.platform.app.assessment.backfill;

import dev.kpssos.platform.assessment.backfill.LegacyCurriculumMapping;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.CurriculumSubject;
import dev.kpssos.platform.curriculum.CurriculumTopic;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The composition-root {@link LegacyCurriculumMapping} (WAVE9_EXECUTION_BRIEF D-W9-4, §4 W9-H): built ONCE from the pinned
 * {@code CurriculumRegistryRepository.findById(KPSS_V1.curriculumVersionId)} tree, over the V009 {@code
 * legacy_subject_id} / {@code legacy_topic_id} columns only.
 *
 * <ul>
 *   <li>A legacy exams id ({@code VARCHAR(128)}, a Core id as text) resolves only when it is EXACTLY the lowercase
 *       canonical text of a curriculum legacy id; anything else (another case, padding, a non-UUID) is {@code UNMAPPED},
 *       never normalized or guessed.
 *   <li>Fail closed at build time: an absent curriculum version refuses the map; a legacy id that two subjects (or two
 *       topics) claim refuses the map (ambiguous — never a first-wins pick). A subject or topic without a legacy id is
 *       simply not reachable.
 * </ul>
 *
 * Pure after construction; no concept fold (W3-OWN-2).
 */
public final class LegacyCurriculumIdMap implements LegacyCurriculumMapping {

  private final UUID curriculumVersionId;
  private final Map<String, UUID> subjectByLegacyId;
  private final Map<String, UUID> topicByLegacyId;

  private LegacyCurriculumIdMap(UUID curriculumVersionId, Map<String, UUID> subjects, Map<String, UUID> topics) {
    this.curriculumVersionId = curriculumVersionId;
    this.subjectByLegacyId = Collections.unmodifiableMap(subjects);
    this.topicByLegacyId = Collections.unmodifiableMap(topics);
  }

  /**
   * Loads the pinned curriculum version and builds the map.
   *
   * @throws IllegalStateException when the version is absent or a legacy id is ambiguous
   */
  public static LegacyCurriculumIdMap load(CurriculumRegistryRepository repository, UUID curriculumVersionId) {
    Objects.requireNonNull(repository, "repository");
    Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
    CurriculumVersion version =
        repository
            .findById(curriculumVersionId)
            .orElseThrow(() -> new IllegalStateException("the pinned curriculum version is not published; the historical backfill refuses to start"));
    return of(version);
  }

  /** Builds the map from one published version (fail closed on an ambiguous legacy id). */
  public static LegacyCurriculumIdMap of(CurriculumVersion version) {
    Objects.requireNonNull(version, "version");
    Map<String, UUID> subjects = new HashMap<>();
    Map<String, UUID> topics = new HashMap<>();
    for (CurriculumSubject subject : version.subjects()) {
      if (subject.legacySubjectId() != null && subjects.putIfAbsent(subject.legacySubjectId().toString(), subject.id()) != null) {
        throw new IllegalStateException("a legacy subject id is claimed by two curriculum subjects; the map is ambiguous");
      }
      for (CurriculumTopic topic : subject.topics()) {
        if (topic.legacyTopicId() != null && topics.putIfAbsent(topic.legacyTopicId().toString(), topic.id()) != null) {
          throw new IllegalStateException("a legacy topic id is claimed by two curriculum topics; the map is ambiguous");
        }
      }
    }
    return new LegacyCurriculumIdMap(version.id(), subjects, topics);
  }

  /** The curriculum version the map was built from. */
  public UUID curriculumVersionId() {
    return curriculumVersionId;
  }

  /** Number of reachable legacy subject ids. */
  public int subjectCount() {
    return subjectByLegacyId.size();
  }

  /** Number of reachable legacy topic ids. */
  public int topicCount() {
    return topicByLegacyId.size();
  }

  @Override
  public Optional<UUID> curriculumSubjectId(String legacySubjectId) {
    return legacySubjectId == null ? Optional.empty() : Optional.ofNullable(subjectByLegacyId.get(legacySubjectId));
  }

  @Override
  public Optional<UUID> curriculumTopicId(String legacyTopicId) {
    return legacyTopicId == null ? Optional.empty() : Optional.ofNullable(topicByLegacyId.get(legacyTopicId));
  }
}
