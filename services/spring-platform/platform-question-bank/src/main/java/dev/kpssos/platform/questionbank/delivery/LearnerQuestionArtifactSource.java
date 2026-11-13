package dev.kpssos.platform.questionbank.delivery;

import java.util.Optional;
import java.util.UUID;

/**
 * The delivery-side port to the DERIVED learner artifacts (lead decision W2-6): delivery code reads artifacts through it
 * and has no path to the answer-key plane. It is implemented by {@code questionbank.derivation.QuestionArtifactDeriver},
 * which derives on read from the learner-safe version row (V017 has no derived-artifact table, and none is added in
 * Wave 5).
 */
public interface LearnerQuestionArtifactSource {

  /** The learner artifact of a published QuestionVersion, or empty when no such version exists. */
  Optional<LearnerQuestionArtifact> learnerArtifact(UUID questionVersionId);

  /** The attempt-serving snapshot of a published QuestionVersion, or empty when no such version exists. */
  Optional<AttemptServingQuestionSnapshot> attemptSnapshot(UUID questionVersionId);
}
