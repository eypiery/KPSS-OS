package dev.kpssos.platform.curriculum.learningmap;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumIdentity;
import dev.kpssos.platform.curriculum.LegacyCurriculumSource;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;

/**
 * The canonical {@code topicKey -> subjectKey} index of one curriculum version marker, built from the bundled {@code
 * KPSS_OS_topics_v1_0.json} (WAVE7_EXECUTION_BRIEF §1 C12, §4 W7-H). Progress rows carry the canonical topic key only;
 * {@code curriculum_topic} stores no key column, so the chain to a {@code curriculum_topic_id} is topicKey -> subjectKey
 * (this index) -> {@link CurriculumIdentity#topicId(String, String, String)}.
 *
 * <p>Fail closed: only {@code (subjectKey, topicKey)} is pinned by the curriculum, so the index REFUSES to exist when a
 * topic key appears in two subjects (or twice in one subject) — the key alone would then be ambiguous and a learner's row
 * could be attributed to the wrong topic. No key is ever guessed.
 *
 * <p>Curriculum-local: it names no Learning type (the learning-map seam stays curriculum code, W7-A rule).
 */
public final class CanonicalTopicKeyIndex {

  private final String curriculumVersionMarker;
  private final Map<String, String> subjectByTopicKey;

  private CanonicalTopicKeyIndex(String curriculumVersionMarker, Map<String, String> subjectByTopicKey) {
    this.curriculumVersionMarker = curriculumVersionMarker;
    this.subjectByTopicKey = subjectByTopicKey;
  }

  /** The index of the bundled canonical curriculum (marker {@value CanonicalJsonCurriculumSource#CURRICULUM_VERSION_MARKER}). */
  public static CanonicalTopicKeyIndex fromBundledJson(ObjectMapper objectMapper) {
    Objects.requireNonNull(objectMapper, "objectMapper");
    LegacyCurriculumSource.LegacyCurriculumTree tree = new CanonicalJsonCurriculumSource(objectMapper).load();
    Map<String, List<String>> topicsBySubject = new LinkedHashMap<>();
    for (LegacyCurriculumSource.LegacySubject subject : tree.subjects()) {
      List<String> keys = new java.util.ArrayList<>();
      for (LegacyCurriculumSource.LegacyTopic topic : subject.topics()) {
        keys.add(topic.key());
      }
      if (topicsBySubject.put(subject.key(), keys) != null) {
        throw new IllegalStateException("canonical curriculum lists subject '" + subject.key() + "' twice");
      }
    }
    return of(tree.curriculumVersionMarker(), topicsBySubject);
  }

  /**
   * Builds an index from an explicit {@code subjectKey -> topicKeys} tree.
   *
   * @throws IllegalStateException when a topic key appears in two subjects or twice in one subject (fail closed)
   * @throws IllegalArgumentException on a blank marker, subject key or topic key
   */
  public static CanonicalTopicKeyIndex of(String curriculumVersionMarker, Map<String, List<String>> topicsBySubject) {
    if (curriculumVersionMarker == null || curriculumVersionMarker.isBlank()) {
      throw new IllegalArgumentException("a curriculum version marker is required");
    }
    Objects.requireNonNull(topicsBySubject, "topicsBySubject");
    Map<String, String> index = new TreeMap<>();
    for (Map.Entry<String, List<String>> subject : topicsBySubject.entrySet()) {
      String subjectKey = subject.getKey();
      if (subjectKey == null || subjectKey.isBlank()) {
        throw new IllegalArgumentException("a subject key must not be blank");
      }
      for (String topicKey : Objects.requireNonNull(subject.getValue(), "topics of " + subjectKey)) {
        if (topicKey == null || topicKey.isBlank()) {
          throw new IllegalArgumentException("a topic key of subject '" + subjectKey + "' is blank");
        }
        String previous = index.put(topicKey, subjectKey);
        if (previous != null) {
          throw new IllegalStateException(
              "topic key '" + topicKey + "' is listed under subject '" + previous + "' and '" + subjectKey
                  + "': a key alone no longer identifies one topic (fail closed)");
        }
      }
    }
    if (index.isEmpty()) {
      throw new IllegalStateException("the canonical curriculum lists no topic");
    }
    return new CanonicalTopicKeyIndex(curriculumVersionMarker, Collections.unmodifiableMap(index));
  }

  /** The curriculum version marker the derived ids belong to (e.g. {@code "1.0"}). */
  public String curriculumVersionMarker() {
    return curriculumVersionMarker;
  }

  /** The number of canonical topic keys. */
  public int size() {
    return subjectByTopicKey.size();
  }

  /** Every canonical topic key, sorted. */
  public java.util.Set<String> topicKeys() {
    return subjectByTopicKey.keySet();
  }

  /** The subject key of a canonical topic key, or empty when the key is not canonical. */
  public Optional<String> subjectOf(String topicKey) {
    return topicKey == null ? Optional.empty() : Optional.ofNullable(subjectByTopicKey.get(topicKey));
  }

  /** The deterministic {@code curriculum_topic_id} of a canonical topic key, or empty when the key is not canonical. */
  public Optional<UUID> topicId(String topicKey) {
    return subjectOf(topicKey).map(subject -> CurriculumIdentity.topicId(curriculumVersionMarker, subject, topicKey));
  }
}
