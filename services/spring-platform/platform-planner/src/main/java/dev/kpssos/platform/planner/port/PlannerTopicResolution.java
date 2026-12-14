package dev.kpssos.platform.planner.port;

import java.util.Objects;
import java.util.UUID;

/**
 * The curriculum topic id of one raw legacy task topic key at the learner's attributed curriculum pin
 * (WAVE8_EXECUTION_BRIEF §2 T3 / T9). Every outcome is typed; only {@link Outcome#RESOLVED} carries a topic id and
 * nothing is guessed. An unresolved key leaves the mirror row's {@code curriculum_topic_id} NULL and is counted in {@code
 * planner_unmapped} (whose {@code outcome} CHECK lists exactly the three unresolved values).
 *
 * @param outcome the outcome
 * @param curriculumTopicId the topic id; non-null iff the outcome is {@link Outcome#RESOLVED}
 */
public record PlannerTopicResolution(Outcome outcome, UUID curriculumTopicId) {

  public enum Outcome {
    /** The key names exactly one topic of the pinned curriculum version. */
    RESOLVED,
    /** Neither a canonical key nor a legacy reference known to the version (quarantined, never guessed). */
    UNKNOWN_KEY,
    /** A known key whose topic is not part of the pinned curriculum version. */
    NOT_IN_VERSION,
    /** The key cannot be attributed to exactly one topic (quarantined, never guessed). */
    AMBIGUOUS;

    public boolean resolved() {
      return this == RESOLVED;
    }
  }

  public PlannerTopicResolution {
    Objects.requireNonNull(outcome, "outcome");
    if (outcome.resolved() != (curriculumTopicId != null)) {
      throw new IllegalArgumentException("curriculumTopicId is present iff the key resolved");
    }
  }

  public static PlannerTopicResolution resolved(UUID curriculumTopicId) {
    return new PlannerTopicResolution(Outcome.RESOLVED, Objects.requireNonNull(curriculumTopicId, "curriculumTopicId"));
  }

  public static PlannerTopicResolution unresolved(Outcome outcome) {
    return new PlannerTopicResolution(outcome, null);
  }
}
