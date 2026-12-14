package dev.kpssos.platform.assessment.domain.grading;

import java.util.Objects;
import java.util.UUID;

/**
 * The outcome of one question (W9-D; T6). This is exactly what the {@code assessment.attempt.completed} v1 event carries
 * per question ({@code {questionVersionId, outcome}}): no selected option, no key, no content hash.
 */
public record QuestionOutcome(UUID questionVersionId, Outcome outcome) {

  public QuestionOutcome {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(outcome, "outcome");
  }
}
