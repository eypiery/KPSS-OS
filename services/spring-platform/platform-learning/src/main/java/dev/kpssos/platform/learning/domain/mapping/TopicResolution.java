package dev.kpssos.platform.learning.domain.mapping;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — one legacy topic reference resolved against an effective mapping (WAVE7_EXECUTION_BRIEF §2 T3, T9).
 *
 * <p>{@code conceptIds} is non-empty iff {@code outcome == MAPPED}; it is stored sorted by the lowercase UUID text and
 * free of duplicates, so two resolutions of the same topic are equal regardless of the order the caller supplied.
 * {@code subjectKey} is the canonical subject of the topic when known (used only to flag subject/topic mismatches);
 * it may be {@code null}.
 */
public record TopicResolution(String subjectKey, TopicResolutionOutcome outcome, List<UUID> conceptIds) {

  /** The single order used for concept ids everywhere in the learning domain: lowercase UUID text. */
  public static final Comparator<UUID> CONCEPT_ORDER = Comparator.comparing(UUID::toString);

  public TopicResolution {
    Objects.requireNonNull(outcome, "outcome");
    Objects.requireNonNull(conceptIds, "conceptIds");
    List<UUID> sorted = new ArrayList<>(conceptIds.size());
    for (UUID id : conceptIds) {
      Objects.requireNonNull(id, "conceptIds element");
      if (!sorted.contains(id)) sorted.add(id);
    }
    if (sorted.size() != conceptIds.size()) {
      throw new IllegalArgumentException("duplicate concept id in a topic resolution");
    }
    sorted.sort(CONCEPT_ORDER);
    if ((outcome == TopicResolutionOutcome.MAPPED) == sorted.isEmpty()) {
      throw new IllegalArgumentException("conceptIds must be non-empty iff outcome is MAPPED (outcome " + outcome + ")");
    }
    conceptIds = List.copyOf(sorted);
  }

  public static TopicResolution mapped(String subjectKey, List<UUID> conceptIds) {
    return new TopicResolution(subjectKey, TopicResolutionOutcome.MAPPED, conceptIds);
  }

  public static TopicResolution unmapped(String subjectKey, TopicResolutionOutcome outcome) {
    return new TopicResolution(subjectKey, outcome, List.of());
  }

  public boolean isMapped() {
    return outcome == TopicResolutionOutcome.MAPPED;
  }
}
