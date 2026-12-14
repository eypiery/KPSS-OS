package dev.kpssos.platform.planner.persistence;

/**
 * W8-E — a refused Planner store operation: a V020 SECURITY DEFINER function's refusal ({@code PS001} not settled / no
 * completed backfill for the learner, {@code PS002} a rebase would move back, {@code PS003} stream not open, {@code PS004}
 * stream halted, {@code PS005} not {@code applied_sequence + 1}, {@code PS009} invalid argument), an append-only
 * rejection ({@code PS000}), a store-detected conflict ({@link #CONFLICT}) or a refused regression of a mirror row
 * ({@link #STALE_POSITION}). {@link #sqlState()} carries the SQLSTATE when the database produced one.
 */
public final class PlannerStoreException extends RuntimeException {

  /** The SQLSTATE of a conflict detected by the store itself (not a database error). */
  public static final String CONFLICT = "PE409";

  /**
   * A mirror write refused because the stored row is already at a higher {@code source_position} than the incoming state
   * (the write would move the row back to an older legacy state). Nothing was written.
   */
  public static final String STALE_POSITION = "PE412";

  private final String sqlState;

  public PlannerStoreException(String message, String sqlState, Throwable cause) {
    super(message + (sqlState == null ? "" : " (SQLSTATE " + sqlState + ")"), cause);
    this.sqlState = sqlState;
  }

  public String sqlState() {
    return sqlState;
  }
}
