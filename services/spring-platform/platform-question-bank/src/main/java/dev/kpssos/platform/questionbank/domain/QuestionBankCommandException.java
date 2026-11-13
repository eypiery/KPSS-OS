package dev.kpssos.platform.questionbank.domain;

import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.util.Map;

/**
 * A typed, fail-closed refusal of a Question Bank authoring command. The machine {@link #code()} is
 * the contract {@code QuestionBankCommandFailureCode} wire value (closed set); the message is safe
 * (ids and rule names only — never draft text, answer keys or SQL bind values). A refused command
 * writes nothing.
 */
public final class QuestionBankCommandException extends PlatformException {

  private final transient QuestionBankCommandFailureCode failure;

  public QuestionBankCommandException(QuestionBankCommandFailureCode failure, String message) {
    this(failure, message, null);
  }

  public QuestionBankCommandException(QuestionBankCommandFailureCode failure, String message, Throwable cause) {
    super(category(failure), failure.wireValue(), message, Map.of(), cause);
    this.failure = failure;
  }

  /** The contract failure code. */
  public QuestionBankCommandFailureCode failure() {
    return failure;
  }

  /** The foundation error category of each failure code (low-cardinality metrics dimension). */
  public static ErrorCategory category(QuestionBankCommandFailureCode failure) {
    return switch (failure) {
      case VALIDATIONFAILED, CONCEPTNOTUSABLE, EXAMMAPPINGINVALID -> ErrorCategory.VALIDATION;
      case QUESTIONNOTFOUND -> ErrorCategory.NOT_FOUND;
      case ROLENOTGRANTED, FOUREYESVIOLATION -> ErrorCategory.FORBIDDEN;
      case QUESTIONALREADYEXISTS, ILLEGALTRANSITION, STALESTATE, REVIEWAPPROVALMISSING -> ErrorCategory.CONFLICT;
      case CONCEPTUSABILITYUNAVAILABLE -> ErrorCategory.UNAVAILABLE;
    };
  }

  public static QuestionBankCommandException validation(String message) {
    return new QuestionBankCommandException(QuestionBankCommandFailureCode.VALIDATIONFAILED, message);
  }
}
