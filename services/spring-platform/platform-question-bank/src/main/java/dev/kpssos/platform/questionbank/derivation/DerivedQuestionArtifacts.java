package dev.kpssos.platform.questionbank.derivation;

import dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifact;
import java.util.Objects;

/** The three artifacts derived from one QuestionVersion (two learner-facing, one secure). */
public record DerivedQuestionArtifacts(LearnerQuestionArtifact learner, AttemptServingQuestionSnapshot attemptSnapshot, SecureGradingArtifact grading) {

  public DerivedQuestionArtifacts {
    Objects.requireNonNull(learner, "learner");
    Objects.requireNonNull(attemptSnapshot, "attemptSnapshot");
    Objects.requireNonNull(grading, "grading");
  }
}
