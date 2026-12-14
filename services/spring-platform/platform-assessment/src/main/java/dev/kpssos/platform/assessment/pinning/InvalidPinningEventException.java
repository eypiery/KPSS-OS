package dev.kpssos.platform.assessment.pinning;

/** A backbone row is not a well-formed {@value PublishedQuestionEvent#EVENT_TYPE} v1 envelope (never carries content). */
public final class InvalidPinningEventException extends RuntimeException {

  public InvalidPinningEventException(String message) {
    super(message);
  }
}
