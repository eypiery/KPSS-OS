package dev.kpssos.platform.curriculum;

import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * The answer of {@link TopicConceptMappingLookup} for one {@code (curriculum_version_id,
 * curriculum_topic_id)}: an explicit {@link Outcome} plus the concept ids ONLY when the outcome is
 * {@link Outcome#MAPPED}. It never invents a concept: a topic that needs one, an unresolved ambiguity,
 * a version with no effective mapping and a topic outside that version each yield an EMPTY id list and
 * their own outcome, so a consumer cannot mistake "nothing" for a mapping.
 *
 * <p>Ids are in the canonical ascending order of their text form (deterministic, identical to
 * PostgreSQL uuid ordering).
 */
public record TopicConceptResolution(Outcome outcome, List<UUID> conceptIds) {

  public enum Outcome {
    /** an EFFECTIVE (sealed) mapping links the topic to one or more concepts */
    MAPPED,
    /** effective mapping exists; this topic has no concept and awaits Knowledge-Engine-governed resolution */
    NEEDS_CONCEPT,
    /** defence in depth: never effective, never authoritative — a sealed mapping cannot contain one */
    UNRESOLVED_AMBIGUOUS,
    /** the curriculum version has no effective (sealed) mapping */
    NO_EFFECTIVE_MAPPING,
    /** the version has an effective mapping but the topic is not part of it */
    TOPIC_NOT_IN_EFFECTIVE_MAPPING
  }

  public TopicConceptResolution {
    if (outcome == null) throw new IllegalArgumentException("outcome is required");
    if (conceptIds == null) throw new IllegalArgumentException("conceptIds is required");
    List<UUID> sorted = conceptIds.stream().sorted(Comparator.comparing(UUID::toString)).toList();
    if ((outcome == Outcome.MAPPED) != !sorted.isEmpty()) {
      throw new IllegalArgumentException("concept ids are present if and only if the outcome is MAPPED");
    }
    conceptIds = sorted;
  }

  public static TopicConceptResolution of(Outcome outcome) {
    return new TopicConceptResolution(outcome, List.of());
  }

  public static TopicConceptResolution mapped(List<UUID> conceptIds) {
    return new TopicConceptResolution(Outcome.MAPPED, conceptIds);
  }
}
