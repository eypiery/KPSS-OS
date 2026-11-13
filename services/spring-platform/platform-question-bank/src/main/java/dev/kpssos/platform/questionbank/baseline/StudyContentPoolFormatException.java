package dev.kpssos.platform.questionbank.baseline;

/** A study-content pool file (or a synthetic pool) that is not a well-formed {@value StudyContentPool#FORMAT} pool. Fails closed. */
public final class StudyContentPoolFormatException extends RuntimeException {

  public StudyContentPoolFormatException(String message) {
    super(message);
  }

  public StudyContentPoolFormatException(String message, Throwable cause) {
    super(message, cause);
  }
}
