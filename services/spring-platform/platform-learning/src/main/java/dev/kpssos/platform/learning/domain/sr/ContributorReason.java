package dev.kpssos.platform.learning.domain.sr;

import dev.kpssos.platform.learning.domain.mapping.TopicResolutionOutcome;

/**
 * W7-D2 — why an audit contributor is {@code UNREPRESENTABLE} (the first three constants) or why an item is
 * {@link SrMergeUnmapped unmapped} (the rest). {@code ANCHOR}, {@code FOLDED} and {@code HISTORICAL} contributors carry
 * no reason. Every name matches V019's {@code learning_unmapped.outcome} CHECK ({@code ^[A-Z][A-Z0-9_]*$}, ≤ 64).
 */
public enum ContributorReason {
  // UNREPRESENTABLE (the first that applies, in this order)
  UNKNOWN_STATUS,
  OFF_LADDER_STEP,
  UNREPRESENTABLE_DATE,
  // UNMAPPED: the item itself names no resolvable topic
  UNKNOWN_REF_TYPE,
  KONU_WITHOUT_TOPIC,
  YANLIS_WITHOUT_WRONG_ANSWER,
  UNKNOWN_WRONG_ANSWER,
  WRONG_ANSWER_WITHOUT_TOPIC,
  // UNMAPPED: the topic did not resolve to concepts (one per non-MAPPED TopicResolutionOutcome)
  TOPIC_NEEDS_CONCEPT,
  TOPIC_UNRESOLVED_AMBIGUOUS,
  TOPIC_NO_EFFECTIVE_MAPPING,
  TOPIC_NOT_IN_EFFECTIVE_MAPPING,
  TOPIC_UNKNOWN_KEY,
  TOPIC_NOT_READY;

  /** True for the reasons an audit contributor's own state can be unrepresentable for (T22). */
  public boolean isUnrepresentableReason() {
    return this == UNKNOWN_STATUS || this == OFF_LADDER_STEP || this == UNREPRESENTABLE_DATE;
  }

  /** True for the reasons no concept can be determined for an item ({@link SrMergeUnmapped}). */
  public boolean isUnmappedReason() {
    return !isUnrepresentableReason();
  }

  public static ContributorReason forTopicOutcome(TopicResolutionOutcome outcome) {
    return switch (outcome) {
      case MAPPED -> throw new IllegalArgumentException("a MAPPED topic has no unmapped reason");
      case NEEDS_CONCEPT -> TOPIC_NEEDS_CONCEPT;
      case UNRESOLVED_AMBIGUOUS -> TOPIC_UNRESOLVED_AMBIGUOUS;
      case NO_EFFECTIVE_MAPPING -> TOPIC_NO_EFFECTIVE_MAPPING;
      case TOPIC_NOT_IN_EFFECTIVE_MAPPING -> TOPIC_NOT_IN_EFFECTIVE_MAPPING;
      case UNKNOWN_TOPIC_KEY -> TOPIC_UNKNOWN_KEY;
      case NOT_READY -> TOPIC_NOT_READY;
    };
  }
}
