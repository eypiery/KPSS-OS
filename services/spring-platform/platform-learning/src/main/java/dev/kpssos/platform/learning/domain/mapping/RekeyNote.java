package dev.kpssos.platform.learning.domain.mapping;

/**
 * W7-D2 — why a row was classified without resolving a topic. A row that reached topic resolution carries its
 * {@link TopicResolutionOutcome} instead; a {@link RekeyEntry} carries exactly one of the two.
 */
public enum RekeyNote {
  /** SR item with a raw {@code ref_type} other than {@code konu} / {@code yanlis}. */
  UNKNOWN_REF_TYPE,
  /** {@code konu} SR item whose {@code topic_id} is NULL. */
  KONU_WITHOUT_TOPIC,
  /** {@code yanlis} SR item whose {@code wrong_answer_id} is NULL. */
  YANLIS_WITHOUT_WRONG_ANSWER,
  /** {@code yanlis} SR item whose wrong answer is not among the learner's wrong answers. */
  UNKNOWN_WRONG_ANSWER,
  /** A row (or the wrong answer behind a {@code yanlis} item) with a NULL topic key. */
  MISSING_TOPIC_KEY
}
