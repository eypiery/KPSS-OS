package dev.kpssos.platform.account.init;

/**
 * The classes of gap a read-only reconciliation between the authorized enumeration and
 * {@code AccountStanding} may surface (MIGRATION_ROADMAP §M12.2 / §M33). Reconciliation NEVER
 * repairs any of these and NEVER transitions standing — it only reports.
 */
public enum ReconciliationGapClass {
  /** Enumerated {@code BASELINE_ACTIVE}, but no {@code account_standing} row exists. */
  ELIGIBLE_IDENTITY_MISSING_STANDING,
  /** Enumerated {@code pending_deletion} / {@code terminated}, but an {@code active} standing row exists. */
  PROTECTED_IDENTITY_UNEXPECTEDLY_ACTIVE,
  /** An {@code account_standing} row exists for a subject the current enumeration does not report. */
  STANDING_WITHOUT_ENUMERATED_IDENTITY,
  /** The enumeration classified one subject inconsistently within this run. */
  CONTRADICTORY_ENUMERATION_DATA,
  /** A previously-completed batch enumerated more identities than the current traversal yields. */
  INCOMPLETE_ENUMERATION_TRAVERSAL;

  /** A stable lower-case label for a bounded metric dimension. */
  public String label() {
    return name().toLowerCase(java.util.Locale.ROOT);
  }
}
