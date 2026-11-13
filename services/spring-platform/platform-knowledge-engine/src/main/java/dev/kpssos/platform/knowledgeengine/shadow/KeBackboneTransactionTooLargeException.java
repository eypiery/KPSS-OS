package dev.kpssos.platform.knowledgeengine.shadow;

/**
 * FAIL CLOSED: one backbone transaction holds more Knowledge Engine fact rows (after the scan position) than one bounded
 * poll may return ({@value KeBackboneReader#MAX_BATCH}). Its rows cannot be ordered by fact sequence as one group, so the
 * reader refuses to return any part of it and the consumer does not advance past it (a transient failure every pass, an
 * operator signal). Unreachable with the W5-E relay, which publishes ONE fact per backbone transaction.
 */
public final class KeBackboneTransactionTooLargeException extends IllegalStateException {

  private static final long serialVersionUID = 1L;

  public KeBackboneTransactionTooLargeException(long appendXid) {
    super("backbone transaction " + appendXid + " holds more than " + KeBackboneReader.MAX_BATCH + " knowledge engine fact rows");
  }
}
