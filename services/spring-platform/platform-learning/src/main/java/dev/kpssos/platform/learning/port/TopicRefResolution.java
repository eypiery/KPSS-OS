package dev.kpssos.platform.learning.port;

import java.util.Objects;
import java.util.UUID;

/**
 * The deterministic curriculum topic id of one raw legacy topic reference in a curriculum version (WAVE7_EXECUTION_BRIEF
 * §1 C12, §2 T3 / T9). A canonical key resolves through {@code CurriculumIdentity.topicId("1.0", subjectKey, topicKey)};
 * a pre-normalisation Core topic UUID through the persisted {@code curriculum_topic.legacy_topic_id}. Topic-level rows
 * need only this id, never a concept mapping.
 *
 * @param outcome the outcome
 * @param curriculumTopicId the topic id; non-null iff the outcome is a {@code RESOLVED_*} one
 */
public record TopicRefResolution(Outcome outcome, UUID curriculumTopicId) {

  public enum Outcome {
    /** A canonical {@code @kpss/curriculum} topic key present in the version. */
    RESOLVED_CANONICAL_KEY,
    /** A legacy Core topic UUID resolved through {@code curriculum_topic.legacy_topic_id}. */
    RESOLVED_LEGACY_UUID,
    /** Neither a canonical key nor a known legacy UUID (quarantined, never guessed). */
    UNKNOWN_REFERENCE,
    /** A known reference whose topic is not in the learner's curriculum version. */
    NOT_IN_VERSION;

    public boolean resolved() {
      return this == RESOLVED_CANONICAL_KEY || this == RESOLVED_LEGACY_UUID;
    }
  }

  public TopicRefResolution {
    Objects.requireNonNull(outcome, "outcome");
    if (outcome.resolved() != (curriculumTopicId != null)) {
      throw new IllegalArgumentException("curriculumTopicId is present iff the reference resolved");
    }
  }

  public static TopicRefResolution unresolved(Outcome outcome) {
    return new TopicRefResolution(outcome, null);
  }
}
