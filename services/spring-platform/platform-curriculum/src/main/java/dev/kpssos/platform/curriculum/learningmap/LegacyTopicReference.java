package dev.kpssos.platform.curriculum.learningmap;

import java.util.Objects;
import java.util.UUID;

/**
 * The curriculum-side answer for one raw legacy {@code topic_id} in one curriculum version (WAVE7_EXECUTION_BRIEF §1 C12,
 * §2 T3 / T9). Every outcome is typed; only a {@code RESOLVED_*} outcome carries a topic id, and nothing is guessed.
 *
 * @param outcome the outcome
 * @param curriculumTopicId the deterministic topic id; non-null iff the outcome is a {@code RESOLVED_*} one
 */
public record LegacyTopicReference(Outcome outcome, UUID curriculumTopicId) {

  public enum Outcome {
    /** A canonical {@code @kpss/curriculum} topic key whose derived topic is part of the version. */
    RESOLVED_CANONICAL_KEY,
    /** A pre-normalisation Core topic UUID found in the version's persisted {@code curriculum_topic.legacy_topic_id}. */
    RESOLVED_LEGACY_UUID,
    /** The legacy reference is SQL NULL (e.g. a {@code yanlis} SR item). */
    NULL_REFERENCE,
    /** Neither a canonical key nor a legacy UUID known to the version (quarantined, never guessed). */
    UNKNOWN_REFERENCE,
    /** A canonical key whose derived topic is not part of the requested curriculum version. */
    NOT_IN_VERSION,
    /** The reference resolved, but the row's subject key names a different subject than the topic's. */
    SUBJECT_MISMATCH;

    public boolean resolved() {
      return this == RESOLVED_CANONICAL_KEY || this == RESOLVED_LEGACY_UUID;
    }
  }

  public LegacyTopicReference {
    Objects.requireNonNull(outcome, "outcome");
    if (outcome.resolved() != (curriculumTopicId != null)) {
      throw new IllegalArgumentException("curriculumTopicId is present iff the reference resolved");
    }
  }

  static LegacyTopicReference unresolved(Outcome outcome) {
    return new LegacyTopicReference(outcome, null);
  }
}
