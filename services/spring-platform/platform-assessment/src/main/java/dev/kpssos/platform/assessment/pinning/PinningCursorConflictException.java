package dev.kpssos.platform.assessment.pinning;

/**
 * The pinning cursor moved under this consumer (another consumer instance advanced it). The transaction is rolled back
 * and the next pass re-reads the cursor; not an incident.
 */
public final class PinningCursorConflictException extends RuntimeException {

  public PinningCursorConflictException(String consumerKey, long expected) {
    super("pin cursor " + consumerKey + " is no longer at " + expected);
  }
}
