package dev.kpssos.platform.account.stage6;

/**
 * The result of resolving whether one identity belongs to the Stage-6 staff-only cohort
 * (MIGRATION_ROADMAP.md §M12.4 Stage 6 "authoritative for a staff-only cohort").
 *
 * <p>Deliberately a three-value decision, not a boolean: an unresolvable / ambiguous lookup
 * (a store outage, a timeout, a malformed record) is a DIFFERENT fact from "this identity is
 * confirmed not staff", and the two must never be collapsed into one "false" that a caller
 * could accidentally treat the same as "confirmed non-staff, safe to proceed on the legacy
 * path". Both {@link #NON_STAFF} and {@link #INDETERMINATE} deny Stage-6 target-command
 * authority (§SEC26 "fail safe on uncertainty"; §FTA6 "an Account Lifecycle outage never
 * grants access") — the distinction exists purely so callers and telemetry can tell "correctly
 * denied" apart from "denied because the answer could not be trusted".
 */
public enum StaffMembershipDecision {
  /** A server-verified, auditable capability grant confirms this identity is in the cohort. */
  STAFF("staff"),
  /** The cohort store was reachable and confirms this identity is NOT in the cohort. */
  NON_STAFF("non_staff"),
  /** The membership could not be established (store unavailable, timeout, malformed record). */
  INDETERMINATE("indeterminate");

  private final String wire;

  StaffMembershipDecision(String wire) {
    this.wire = wire;
  }

  /** A stable, low-cardinality token safe to use as a telemetry attribute value (§O11 / §M38). */
  public String wire() {
    return wire;
  }
}
