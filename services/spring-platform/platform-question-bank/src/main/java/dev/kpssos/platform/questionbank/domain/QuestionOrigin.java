package dev.kpssos.platform.questionbank.domain;

/**
 * Where a question / version comes from — exactly the V017 {@code chk_question_origin} list and the
 * contract {@code QuestionBankQuestionOrigin}. Only {@link #MIGRATION_BASELINE} (always publish
 * sequence 1, W5-N) may carry no concept ids (decision T9); W5-L authors {@link #AUTHORED} only.
 */
public enum QuestionOrigin {
  AUTHORED,
  MIGRATION_BASELINE;

  public String wire() {
    return name();
  }
}
