package dev.kpssos.platform.account.stage6;

/**
 * The Stage-6 canary routing mode (MIGRATION_ROADMAP.md §M12.4 Stage 6, Rollback column
 * "flag off"; Stage-6 planning report §7 "Routing / Feature-Flag Model").
 *
 * <p>Only the two LOCAL modes exist as an implementation this round. A real, deployable
 * {@code STAFF_CANARY} mode is explicitly out of scope — it requires {@code EXTERNAL_CERTIFIED}
 * evidence this repository does not yet have (§M8.1) — so it is deliberately NOT a value of
 * this enum; adding it is future work gated on that evidence, not a local decision.
 */
public enum CanaryRoutingMode {
  /** Default. No Stage-6 target-command authority exists for anyone. */
  OFF,
  /** Usable only from local/hermetic test wiring; never reachable from any deployed composition. */
  LOCAL_TEST_ONLY
}
