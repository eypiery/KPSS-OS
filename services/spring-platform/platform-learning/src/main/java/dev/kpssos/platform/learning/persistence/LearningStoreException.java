package dev.kpssos.platform.learning.persistence;

/**
 * W7-E — a refused Learning store operation: a V019 SECURITY DEFINER function's refusal ({@code LS001} not settled / no
 * completed backfill, {@code LS002} rebase would move back, {@code LS003} stream not open, {@code LS004} stream halted,
 * {@code LS005} not {@code applied_sequence + 1}, {@code LS009} invalid argument) or an idempotency conflict (an
 * evidence revision re-appended with a different payload digest). {@link #sqlState()} carries the SQLSTATE when the
 * database produced one.
 */
public final class LearningStoreException extends RuntimeException {

  /** The SQLSTATE of an idempotency conflict detected by the store itself (not a database error). */
  public static final String CONFLICT = "LE409";

  private final String sqlState;

  public LearningStoreException(String message, String sqlState, Throwable cause) {
    super(message + (sqlState == null ? "" : " (SQLSTATE " + sqlState + ")"), cause);
    this.sqlState = sqlState;
  }

  public String sqlState() {
    return sqlState;
  }
}
