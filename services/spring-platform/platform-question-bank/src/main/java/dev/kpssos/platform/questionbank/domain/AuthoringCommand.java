package dev.kpssos.platform.questionbank.domain;

/**
 * The five Question Bank authoring commands (their contract {@code x-contract.name}) and the role
 * each one requires in the append-only role log (golden {@code lifecycle.commandRoles}).
 */
public enum AuthoringCommand {
  CREATE("questionBank.createQuestion", QuestionBankRole.AUTHOR),
  REVISE("questionBank.reviseQuestion", QuestionBankRole.AUTHOR),
  SUBMIT("questionBank.submitQuestionForReview", QuestionBankRole.AUTHOR),
  REVIEW("questionBank.reviewQuestion", QuestionBankRole.REVIEWER),
  PUBLISH("questionBank.publishQuestion", QuestionBankRole.RELEASE_MANAGER);

  private final String contractName;
  private final QuestionBankRole requiredRole;

  AuthoringCommand(String contractName, QuestionBankRole requiredRole) {
    this.contractName = contractName;
    this.requiredRole = requiredRole;
  }

  public String contractName() {
    return contractName;
  }

  public QuestionBankRole requiredRole() {
    return requiredRole;
  }
}
