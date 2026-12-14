package dev.kpssos.platform.app.assessment.backfill;

/** The exams-api historical baseline is unreachable, timed out or answered a non-200 status. Never carries the credential. */
public final class HistoricalBaselineUnavailableException extends RuntimeException {

  public HistoricalBaselineUnavailableException(String message) {
    super(message);
  }
}
