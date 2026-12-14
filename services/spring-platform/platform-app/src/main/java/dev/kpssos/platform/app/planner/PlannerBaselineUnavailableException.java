package dev.kpssos.platform.app.planner;

/**
 * The planner-api baseline could not be read (transport failure, timeout, interruption or a non-200 answer — a 403 from
 * the {@code PLANNER_BASELINE_ONLY_CALLER_IDS} ceiling included). Fail closed: the backfill / parity run stops; never an
 * empty page. The message carries no URL query, credential or row.
 */
public final class PlannerBaselineUnavailableException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public PlannerBaselineUnavailableException(String message) {
    super(message);
  }
}
