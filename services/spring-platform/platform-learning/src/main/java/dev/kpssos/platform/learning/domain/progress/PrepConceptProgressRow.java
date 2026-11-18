package dev.kpssos.platform.learning.domain.progress;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-D1 — one {@code preparation_concept_progress} row derived by a concept-progress rule (WAVE7_EXECUTION_BRIEF §2 T2
 * item 5). The Preparation id, user id, {@code origin} and {@code migrated_at} belong to the caller ({@code
 * ConceptStage}, T21), not to the rule.
 *
 * @param contributingTopicIds the mapping's whole fan-in for the concept, sorted (never empty)
 */
public record PrepConceptProgressRow(
    UUID conceptId, boolean isCompleted, List<UUID> contributingTopicIds, String ruleId, UUID mappingId) {

  public PrepConceptProgressRow {
    Objects.requireNonNull(conceptId, "conceptId");
    Objects.requireNonNull(contributingTopicIds, "contributingTopicIds");
    Objects.requireNonNull(ruleId, "ruleId");
    Objects.requireNonNull(mappingId, "mappingId");
    if (contributingTopicIds.isEmpty()) throw new IllegalArgumentException("contributingTopicIds must not be empty");
    contributingTopicIds = List.copyOf(contributingTopicIds);
  }
}
