package dev.kpssos.platform.curriculum.learningmap;

import dev.kpssos.platform.curriculum.MappingDisposition;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;

/**
 * One curriculum version's EFFECTIVE (sealed) Topic -> Concept mapping, read whole (WAVE7_EXECUTION_BRIEF §2 T3 / T9 /
 * T12): the mapping id, the catalog label recorded on its seal, every topic's disposition and fan-out, and every
 * concept's fan-in — the sorted, non-empty list of {@code curriculum_topic_id}s the mapping maps to it, including topics
 * no learner has a row for.
 *
 * <p>Ids are ordered by their canonical lowercase text (the PostgreSQL uuid / JSON order).
 *
 * @param mappingId the sealed artifact
 * @param curriculumVersionId its curriculum version
 * @param catalogLabel the catalog label recorded on the seal
 * @param topics every topic of the artifact -> its disposition and concepts
 * @param fanIn every mapped concept -> its sorted topic ids
 */
public record EffectiveMappingSnapshot(
    UUID mappingId,
    UUID curriculumVersionId,
    String catalogLabel,
    SortedMap<UUID, TopicFanOut> topics,
    SortedMap<UUID, List<UUID>> fanIn) {

  /** The canonical id order (lowercase text). */
  public static final Comparator<UUID> ID_ORDER = Comparator.comparing(UUID::toString);

  /** One topic's disposition and its sorted concepts (non-empty iff {@code MAPPED}). */
  public record TopicFanOut(MappingDisposition disposition, List<UUID> conceptIds) {
    public TopicFanOut {
      Objects.requireNonNull(disposition, "disposition");
      List<UUID> sorted = new ArrayList<>(List.copyOf(Objects.requireNonNull(conceptIds, "conceptIds")));
      sorted.sort(ID_ORDER);
      if ((disposition == MappingDisposition.MAPPED) == sorted.isEmpty()) {
        throw new IllegalArgumentException("a topic carries concepts iff it is MAPPED");
      }
      conceptIds = List.copyOf(sorted);
    }
  }

  public EffectiveMappingSnapshot {
    Objects.requireNonNull(mappingId, "mappingId");
    Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
    Objects.requireNonNull(catalogLabel, "catalogLabel");
    TreeMap<UUID, TopicFanOut> topicCopy = new TreeMap<>(ID_ORDER);
    topicCopy.putAll(Objects.requireNonNull(topics, "topics"));
    TreeMap<UUID, List<UUID>> fanInCopy = new TreeMap<>(ID_ORDER);
    for (Map.Entry<UUID, List<UUID>> e : Objects.requireNonNull(fanIn, "fanIn").entrySet()) {
      List<UUID> sorted = new ArrayList<>(e.getValue());
      sorted.sort(ID_ORDER);
      if (sorted.isEmpty()) throw new IllegalArgumentException("a mapped concept has a non-empty fan-in");
      fanInCopy.put(e.getKey(), List.copyOf(sorted));
    }
    topics = Collections.unmodifiableSortedMap(topicCopy);
    fanIn = Collections.unmodifiableSortedMap(fanInCopy);
  }

  /** Builds a snapshot from the per-topic fan-out; the per-concept fan-in is derived (never read from a learner). */
  public static EffectiveMappingSnapshot of(UUID mappingId, UUID curriculumVersionId, String catalogLabel, Map<UUID, TopicFanOut> topics) {
    TreeMap<UUID, List<UUID>> fanIn = new TreeMap<>(ID_ORDER);
    for (Map.Entry<UUID, TopicFanOut> topic : topics.entrySet()) {
      for (UUID concept : topic.getValue().conceptIds()) {
        fanIn.computeIfAbsent(concept, k -> new ArrayList<>()).add(topic.getKey());
      }
    }
    return new EffectiveMappingSnapshot(mappingId, curriculumVersionId, catalogLabel, new TreeMap<>(topics), fanIn);
  }

  /** Topics sealed as anything but {@code MAPPED} ({@code needs_concept}; an ambiguous one can never be sealed). */
  public int notMappedTopicCount() {
    int n = 0;
    for (TopicFanOut t : topics.values()) {
      if (t.disposition() != MappingDisposition.MAPPED) n++;
    }
    return n;
  }

  /** Every distinct mapped concept, sorted. */
  public List<UUID> conceptIds() {
    return List.copyOf(fanIn.keySet());
  }
}
