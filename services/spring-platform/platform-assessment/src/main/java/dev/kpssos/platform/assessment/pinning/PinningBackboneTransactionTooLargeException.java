package dev.kpssos.platform.assessment.pinning;

/**
 * One backbone transaction holds more rows than one bounded page: the pinning reader never splits it (fail closed). It
 * names the transaction and its first row's {@code event_id} ({@code pin_incident.event_id} is NOT NULL).
 */
public final class PinningBackboneTransactionTooLargeException extends RuntimeException {

  private final long appendXid;
  private final String firstEventId;

  public PinningBackboneTransactionTooLargeException(long appendXid, String firstEventId, int limit) {
    super("backbone transaction " + appendXid + " holds more than " + limit + " question-version-published rows");
    this.appendXid = appendXid;
    this.firstEventId = firstEventId;
  }

  public long appendXid() {
    return appendXid;
  }

  /** The {@code event_id} of the transaction's first row after the cursor. */
  public String firstEventId() {
    return firstEventId;
  }
}
