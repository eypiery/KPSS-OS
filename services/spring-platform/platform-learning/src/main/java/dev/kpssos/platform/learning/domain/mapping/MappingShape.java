package dev.kpssos.platform.learning.domain.mapping;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W7-D2 — the effective mapping as the re-key planner reads it: the resolution per raw legacy topic reference and, per
 * concept, its <b>whole</b> mapping fan-in (sorted, non-empty topic references in the same key space as
 * {@code resolutions}; WAVE7_EXECUTION_BRIEF §2 T3 {@code conceptFanIn}). The fan-in decides {@code MERGE_N_1} from the
 * mapping, never from which topics a learner happens to have rows for.
 *
 * <p>Consistency is checked (a caller bug fails closed): every concept of a {@code MAPPED} resolution has a fan-in that
 * lists that topic.
 */
public record MappingShape(Map<String, TopicResolution> resolutions, Map<UUID, List<String>> fanIn) {

  public MappingShape {
    resolutions = Map.copyOf(Objects.requireNonNull(resolutions, "resolutions"));
    Map<UUID, List<String>> copy = new HashMap<>();
    for (Map.Entry<UUID, List<String>> e : Objects.requireNonNull(fanIn, "fanIn").entrySet()) {
      List<String> topics = new ArrayList<>(new TreeSet<>(e.getValue()));
      if (topics.isEmpty() || topics.size() != e.getValue().size()) {
        throw new IllegalArgumentException("fan-in of " + e.getKey() + " must be non-empty and duplicate-free");
      }
      copy.put(Objects.requireNonNull(e.getKey(), "fan-in concept"), List.copyOf(topics));
    }
    for (Map.Entry<String, TopicResolution> e : resolutions.entrySet()) {
      for (UUID concept : e.getValue().conceptIds()) {
        List<String> topics = copy.get(concept);
        if (topics == null || !topics.contains(e.getKey())) {
          throw new IllegalArgumentException("fan-in of " + concept + " does not list mapped topic " + e.getKey());
        }
      }
    }
    fanIn = Map.copyOf(copy);
  }

  /**
   * The shape whose fan-in is the exact inverse of the given resolutions; correct only when the resolutions cover every
   * topic of the mapping (e.g. a whole synthetic fixture).
   */
  public static MappingShape fromResolutions(Map<String, TopicResolution> resolutions) {
    Map<UUID, List<String>> fanIn = new HashMap<>();
    for (Map.Entry<String, TopicResolution> e : resolutions.entrySet()) {
      for (UUID concept : e.getValue().conceptIds()) {
        fanIn.computeIfAbsent(concept, c -> new ArrayList<>()).add(e.getKey());
      }
    }
    return new MappingShape(resolutions, fanIn);
  }
}
