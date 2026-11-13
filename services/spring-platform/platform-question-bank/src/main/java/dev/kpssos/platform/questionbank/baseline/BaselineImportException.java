package dev.kpssos.platform.questionbank.baseline;

/** The W5-N baseline import refused to run or to finish; the transaction rolled back and NOTHING was written. */
public final class BaselineImportException extends RuntimeException {

  public BaselineImportException(String message) {
    super(message);
  }

  public BaselineImportException(String message, Throwable cause) {
    super(message, cause);
  }
}
