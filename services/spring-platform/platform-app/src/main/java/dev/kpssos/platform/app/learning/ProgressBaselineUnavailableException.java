package dev.kpssos.platform.app.learning;

/**
 * The progress-api learning baseline could not be read (transport failure, timeout, interruption or a non-200 answer).
 * Fail closed: the backfill / parity run stops; never an empty page. The message carries no URL query, credential or row.
 */
public final class ProgressBaselineUnavailableException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public ProgressBaselineUnavailableException(String message) {
    super(message);
  }
}
