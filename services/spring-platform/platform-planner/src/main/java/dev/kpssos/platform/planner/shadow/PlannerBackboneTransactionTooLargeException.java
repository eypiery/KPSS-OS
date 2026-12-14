package dev.kpssos.platform.planner.shadow;

/**
 * W8-F — FAIL CLOSED: one backbone transaction holds more Planner fact rows (after the scan position) than one bounded
 * poll may return ({@value PlannerBackboneReader#MAX_BATCH}). Its rows cannot be ordered as one group, so the reader
 * refuses to return any part of it and the consumer does not advance past it (a transient failure every pass, an
 * operator signal). W8-T publishes at most 500 envelopes per backbone transaction (WAVE8_EXECUTION_BRIEF §2 T5), so this
 * is unreachable with the real relay.
 */
public final class PlannerBackboneTransactionTooLargeException extends IllegalStateException {

  private static final long serialVersionUID = 1L;

  public PlannerBackboneTransactionTooLargeException(long appendXid) {
    super("backbone transaction " + appendXid + " holds more than " + PlannerBackboneReader.MAX_BATCH + " planner fact rows");
  }
}
