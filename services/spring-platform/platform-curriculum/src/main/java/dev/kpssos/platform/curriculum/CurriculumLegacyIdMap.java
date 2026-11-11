package dev.kpssos.platform.curriculum;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * The {@code legacy_topic_id -> curriculum_topic_id} map (MIGRATION_ROADMAP §M13.2; Wave 3 gap S4),
 * built from a Core tree that carries legacy ids (a LOCAL snapshot) against a published
 * {@link CurriculumVersion}. Pure: no I/O.
 *
 * <p>Fail closed: a legacy topic whose deterministic curriculum topic is absent from the published
 * version, or a legacy topic without a legacy id, refuses the whole map — a partial map is never
 * returned. It is LOCAL evidence for a disposable database only; real provider ids are an EXTERNAL
 * gate.
 */
public final class CurriculumLegacyIdMap {

  /** A map that cannot be built completely. The message names keys, never ids. */
  public static final class IncompleteMapException extends RuntimeException {
    public IncompleteMapException(String message) {
      super(message);
    }
  }

  private final Map<UUID, UUID> curriculumTopicIdByLegacyTopicId;

  private CurriculumLegacyIdMap(Map<UUID, UUID> map) {
    this.curriculumTopicIdByLegacyTopicId = Collections.unmodifiableMap(map);
  }

  public static CurriculumLegacyIdMap build(CurriculumVersion published, LegacyCurriculumSource.LegacyCurriculumTree legacy) {
    Map<UUID, UUID> map = new LinkedHashMap<>();
    for (LegacyCurriculumSource.LegacySubject subject : legacy.subjects()) {
      UUID subjectId = CurriculumIdentity.subjectId(legacy.curriculumVersionMarker(), subject.key());
      CurriculumSubject publishedSubject =
          published.subjects().stream()
              .filter(s -> s.id().equals(subjectId))
              .findFirst()
              .orElseThrow(() -> new IncompleteMapException("subject '" + subject.key() + "' is not in the published version"));
      for (LegacyCurriculumSource.LegacyTopic topic : subject.topics()) {
        if (topic.legacyTopicId() == null) {
          throw new IncompleteMapException("topic '" + subject.key() + "/" + topic.key() + "' carries no legacy id");
        }
        UUID topicId = CurriculumIdentity.topicId(legacy.curriculumVersionMarker(), subject.key(), topic.key());
        boolean present = publishedSubject.topics().stream().anyMatch(t -> t.id().equals(topicId));
        if (!present) {
          throw new IncompleteMapException("topic '" + subject.key() + "/" + topic.key() + "' is not in the published version");
        }
        if (map.putIfAbsent(topic.legacyTopicId(), topicId) != null) {
          throw new IncompleteMapException("a legacy topic id appears twice");
        }
      }
    }
    return new CurriculumLegacyIdMap(map);
  }

  public Optional<UUID> curriculumTopicId(UUID legacyTopicId) {
    return Optional.ofNullable(curriculumTopicIdByLegacyTopicId.get(legacyTopicId));
  }

  public int size() {
    return curriculumTopicIdByLegacyTopicId.size();
  }

  public Map<UUID, UUID> asMap() {
    return curriculumTopicIdByLegacyTopicId;
  }
}
