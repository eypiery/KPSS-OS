package dev.kpssos.platform.assessment.application;

import dev.kpssos.platform.assessment.domain.attempt.AttemptFailure;

/**
 * The closed list of attempt-engine refusals (WAVE9_EXECUTION_BRIEF §4 W9-E, D-W9-6 / D-W9-7, T5 / T6): W9-D's four
 * state-machine failures plus the service-level ones. Every refusal is fail closed: nothing is written when it is
 * raised. Wire values are the enum names (W9-P maps them to HTTP).
 */
public enum AttemptRefusal {
  /** The attempt does not exist, or it belongs to another learner (indistinguishable on purpose). */
  NOT_FOUND,
  /** The caller has no migrated baseline Preparation (D-W9-7). */
  PREPARATION_NOT_ESTABLISHED,
  /** No Exam Catalog scoring policy is registered for the pinned ExamVersion (D-W9-1). */
  SCORING_POLICY_NOT_REGISTERED,
  /** A requested QuestionVersion has no Assessment-owned pinned copy; there is never a Question Bank fallback (T5). */
  QUESTION_NOT_PINNED,
  /** W9-D: the question list is empty or longer than the pinned ExamVersion's total question count (D-W9-6). */
  ATTEMPT_SIZE_OUT_OF_RANGE,
  /** W9-D: the question list names one QuestionVersion twice. */
  DUPLICATE_QUESTION,
  /** W9-D: the attempt is already submitted, so answers are closed. */
  ATTEMPT_ALREADY_SUBMITTED,
  /** W9-D: the answered QuestionVersion is not part of the attempt. */
  QUESTION_NOT_IN_ATTEMPT,
  /** The selected option id is not an option of the pinned snapshot. */
  OPTION_NOT_IN_QUESTION,
  /** A grading key is missing or was pinned for another content hash: grading refuses rather than guesses (T6). */
  GRADING_KEY_UNAVAILABLE;

  /** The service refusal of a W9-D state-machine failure (same name). */
  public static AttemptRefusal of(AttemptFailure failure) {
    return valueOf(failure.name());
  }
}
