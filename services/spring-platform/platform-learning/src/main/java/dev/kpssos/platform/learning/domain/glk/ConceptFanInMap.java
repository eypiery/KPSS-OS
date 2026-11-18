package dev.kpssos.platform.learning.domain.glk;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;

/**
 * W7-D1 — the effective mapping's whole per-concept fan-in as the pure Learning rules consume it (WAVE7_EXECUTION_BRIEF
 * §2 T3 {@code ConceptResolutionPort.conceptFanIn}: concept → the sorted, non-empty list of every {@code
 * curriculum_topic_id} the mapping maps to it, including topics no learner has a row for).
 *
 * <p>The rules take the plain map (the caller converts a port answer), validate it here and never depend on the order
 * the caller supplied: concepts and topics are re-sorted by {@link #ID_ORDER}.
 */
public final class ConceptFanInMap {

  /**
   * The one id order of the Learning rules: lowercase UUID text (= the TypeScript mirrors' UTF-16 string order and
   * PostgreSQL's {@code uuid} order), never {@link UUID#compareTo} (signed-long order).
   */
  public static final Comparator<UUID> ID_ORDER = Comparator.comparing(UUID::toString);

  private ConceptFanInMap() {}

  /** The fan-in is not one valid fan-in (an empty list, a repeated topic, a null). */
  public static final class InvalidFanIn extends IllegalArgumentException {
    InvalidFanIn(String message) {
      super(message);
    }
  }

  /** Validated, sorted, immutable copy of {@code fanIn}. */
  public static SortedMap<UUID, List<UUID>> normalise(Map<UUID, ? extends Collection<UUID>> fanIn) {
    Objects.requireNonNull(fanIn, "fanIn");
    TreeMap<UUID, List<UUID>> out = new TreeMap<>(ID_ORDER);
    for (Map.Entry<UUID, ? extends Collection<UUID>> e : fanIn.entrySet()) {
      UUID conceptId = e.getKey();
      if (conceptId == null) throw new InvalidFanIn("null concept id in the fan-in");
      Collection<UUID> topics = e.getValue();
      if (topics == null || topics.isEmpty()) throw new InvalidFanIn("concept " + conceptId + " has an empty fan-in");
      List<UUID> sorted = new ArrayList<>(topics.size());
      for (UUID topicId : topics) {
        if (topicId == null) throw new InvalidFanIn("concept " + conceptId + " lists a null topic");
        sorted.add(topicId);
      }
      sorted.sort(ID_ORDER);
      for (int i = 1; i < sorted.size(); i++) {
        if (sorted.get(i).equals(sorted.get(i - 1))) {
          throw new InvalidFanIn("concept " + conceptId + " lists topic " + sorted.get(i) + " twice");
        }
      }
      out.put(conceptId, List.copyOf(sorted));
    }
    return Collections.unmodifiableSortedMap(out);
  }
}
