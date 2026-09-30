package dev.kpssos.platform.curriculum;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * The Topic-side row of a mapping artifact: one {@code curriculum_topic_id}, its {@link
 * MappingDisposition}, and — for a MAPPED topic — its ONE OR MORE ID-only {@link ConceptRef}s.
 *
 * <p>MANY-TO-MANY by construction (MIGRATION_ROADMAP §M13.3 {@code (curriculum_version_id,
 * curriculum_topic_id) -> concept_id[]}): a topic may carry any number of distinct concepts, and the
 * same concept may appear in many entries. Invariants enforced here (and again by the schema):
 *
 * <ul>
 *   <li>MAPPED carries at least one concept, all distinct;
 *   <li>NEEDS_CONCEPT and AMBIGUOUS carry NO concept at all — a topic without a concept is never
 *       given a stand-in, and an unresolved ambiguity never carries an effective link;
 *   <li>{@code humanResolved} (an ambiguity settled by a recorded human review) is only meaningful
 *       for a MAPPED topic.
 * </ul>
 *
 * <p>Concepts are held in the canonical ascending order of their text form, so equality, the content
 * digest and any exposed ordering are deterministic regardless of the order they were supplied in.
 */
public record TopicMappingEntry(
    UUID curriculumTopicId, MappingDisposition disposition, boolean humanResolved, List<ConceptRef> concepts) {

  public TopicMappingEntry {
    if (curriculumTopicId == null) throw new IllegalArgumentException("curriculumTopicId is required");
    if (disposition == null) throw new IllegalArgumentException("disposition is required");
    if (concepts == null) throw new IllegalArgumentException("concepts is required");

    List<ConceptRef> sorted = new ArrayList<>(concepts);
    sorted.sort(Comparator.comparing(c -> c.id().toString()));
    Set<UUID> seen = new HashSet<>();
    for (ConceptRef c : sorted) {
      if (!seen.add(c.id())) {
        throw new IllegalArgumentException("duplicate Topic<->Concept link: " + c.id());
      }
    }

    if (disposition == MappingDisposition.MAPPED) {
      if (sorted.isEmpty()) throw new IllegalArgumentException("a MAPPED topic needs at least one concept link");
    } else if (!sorted.isEmpty()) {
      throw new IllegalArgumentException("only a MAPPED topic may carry concept links (" + disposition + ")");
    }
    if (humanResolved && disposition != MappingDisposition.MAPPED) {
      throw new IllegalArgumentException("only a MAPPED topic can be human-resolved");
    }
    concepts = List.copyOf(sorted);
  }

  /** A topic mapped directly to one OR MORE concepts. */
  public static TopicMappingEntry mapped(UUID topicId, ConceptRef... concepts) {
    return new TopicMappingEntry(topicId, MappingDisposition.MAPPED, false, List.of(concepts));
  }

  /** A topic that was ambiguous and was settled by a recorded human review decision. */
  public static TopicMappingEntry resolvedByReview(UUID topicId, ConceptRef... concepts) {
    return new TopicMappingEntry(topicId, MappingDisposition.MAPPED, true, List.of(concepts));
  }

  /** A topic with no valid concept — left for future Knowledge-Engine-governed resolution. */
  public static TopicMappingEntry needsConcept(UUID topicId) {
    return new TopicMappingEntry(topicId, MappingDisposition.NEEDS_CONCEPT, false, List.of());
  }

  /** A topic that cannot safely be mapped automatically and awaits a human decision. */
  public static TopicMappingEntry ambiguous(UUID topicId) {
    return new TopicMappingEntry(topicId, MappingDisposition.AMBIGUOUS, false, List.of());
  }
}
