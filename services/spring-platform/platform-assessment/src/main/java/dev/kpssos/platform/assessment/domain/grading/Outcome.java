package dev.kpssos.platform.assessment.domain.grading;

/** The deterministic outcome of one graded question (W9-D; T6). Wire values are the enum names. */
public enum Outcome {
  /** the selected option is the key */
  CORRECT,
  /** an option was selected and it is not the key */
  WRONG,
  /** no option was selected (never the same as WRONG) */
  BLANK
}
