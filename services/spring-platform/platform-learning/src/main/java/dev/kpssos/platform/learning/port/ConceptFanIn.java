package dev.kpssos.platform.learning.port;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;

/**
 * The effective sealed mapping's whole per-concept fan-in (WAVE7_EXECUTION_BRIEF §2 T3): every concept the mapping maps
 * to, with the sorted, non-empty list of {@code curriculum_topic_id}s mapped to it — including topics no learner has a
 * row for. It is the only source of the fan-in for GLK contributors, {@code preparation_concept_progress} and the
 * concept stage (T2 items 3 and 5, T21).
 *
 * @param mappingId the effective sealed mapping
 * @param curriculumVersionId its curriculum version
 * @param fanIn concept id -> sorted distinct topic ids; keys and topic ids ordered by {@link ConceptResolution#CONCEPT_ORDER}
 */
public record ConceptFanIn(UUID mappingId, UUID curriculumVersionId, SortedMap<UUID, List<UUID>> fanIn) {

  public ConceptFanIn {
    Objects.requireNonNull(mappingId, "mappingId");
    Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
    Objects.requireNonNull(fanIn, "fanIn");
    TreeMap<UUID, List<UUID>> copy = new TreeMap<>(ConceptResolution.CONCEPT_ORDER);
    for (Map.Entry<UUID, List<UUID>> entry : fanIn.entrySet()) {
      UUID concept = Objects.requireNonNull(entry.getKey(), "concept id");
      List<UUID> topics = new ArrayList<>(List.copyOf(Objects.requireNonNull(entry.getValue(), "fan-in of " + concept)));
      if (topics.isEmpty()) {
        throw new IllegalArgumentException("every mapped concept has a non-empty fan-in");
      }
      topics.sort(ConceptResolution.CONCEPT_ORDER);
      for (int i = 1; i < topics.size(); i++) {
        if (topics.get(i - 1).equals(topics.get(i))) {
          throw new IllegalArgumentException("a concept's fan-in lists each topic once");
        }
      }
      copy.put(concept, List.copyOf(topics));
    }
    fanIn = Collections.unmodifiableSortedMap(copy);
  }

  /** The concept's fan-in, or an empty list when the mapping does not map to it. */
  public List<UUID> topicsOf(UUID conceptId) {
    List<UUID> topics = fanIn.get(conceptId);
    return topics == null ? List.of() : topics;
  }
}
