package dev.kpssos.platform.assessment.domain.attempt;

/** The typed refusals of the {@link Attempt} state machine (W9-D). Stable codes; never carry an id. */
public enum AttemptFailure {
  /** an answer or a submit after the attempt was submitted */
  ATTEMPT_ALREADY_SUBMITTED,
  /** the same question version appears twice in one attempt */
  DUPLICATE_QUESTION,
  /** the attempt has 0 questions or more than the exam version's total question count */
  ATTEMPT_SIZE_OUT_OF_RANGE,
  /** an answer names a question version that is not part of the attempt */
  QUESTION_NOT_IN_ATTEMPT
}
