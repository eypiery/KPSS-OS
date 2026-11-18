package dev.kpssos.platform.learning.shadow;

/**
 * FAIL CLOSED: one backbone transaction holds more Learning fact rows (after the scan position) than one bounded poll
 * may return ({@value LearningBackboneReader#MAX_BATCH}). Its rows cannot be ordered as one group, so the reader refuses
 * to return any part of it and the consumer does not advance past it (a transient failure every pass, an operator
 * signal). W7-T publishes at most 500 envelopes per backbone transaction (WAVE7_EXECUTION_BRIEF §2 T5), so this is
 * unreachable with the real relay.
 */
public final class LearningBackboneTransactionTooLargeException extends IllegalStateException {

  private static final long serialVersionUID = 1L;

  public LearningBackboneTransactionTooLargeException(long appendXid) {
    super("backbone transaction " + appendXid + " holds more than " + LearningBackboneReader.MAX_BATCH + " learning fact rows");
  }
}
