/**
 * @fileoverview Migration routing control-plane types.
 *
 * Wave 0 / W0-C1. The migration state vocabulary mirrors the canonical M8 state
 * machine (MIGRATION_ROADMAP §M8) so a routing decision is always expressed in
 * the same terms the roadmap uses — no parallel notion of "half migrated".
 *
 * This file introduces NO runtime, NO service, and NO authority move. It is the
 * type surface for a decision function that, in Wave 0, always resolves to
 * legacy authority.
 */

/**
 * The explicit migration state a bounded context carries (MIGRATION_ROADMAP
 * §M8). Wave 0: every context is `LEGACY_AUTHORITY`.
 */
export const MIGRATION_STATES = [
  "LEGACY_AUTHORITY",
  "TARGET_BOOTSTRAPPING",
  "BACKFILLING",
  "SHADOWING",
  "READY_FOR_CUTOVER",
  "TARGET_AUTHORITY",
  "STABILIZING",
  "LEGACY_READ_ONLY",
  "LEGACY_RETIRED",
] as const;

export type MigrationState = (typeof MIGRATION_STATES)[number];

/** The state a context is in until a later wave deliberately moves it. */
export const DEFAULT_MIGRATION_STATE: MigrationState = "LEGACY_AUTHORITY";

export function isMigrationState(value: unknown): value is MigrationState {
  return typeof value === "string" && (MIGRATION_STATES as readonly string[]).includes(value);
}

/**
 * The class of an eligible request. Unknown / unspecified is treated as `write`
 * — the conservative choice, since a write is an authoritative mutation and a
 * misclassified write must never leak to a future target.
 */
export type RequestClass = "read" | "write";

export const DEFAULT_REQUEST_CLASS: RequestClass = "write";

export function normalizeRequestClass(value: unknown): RequestClass {
  return value === "read" ? "read" : "write";
}

/** Which owner an eligible request is routed to. */
export type RoutingAuthority = "legacy" | "target";

/** Why a routing decision resolved the way it did — inspectable + testable. */
export type RoutingDecisionSource =
  /** No configuration for this context — the safe default. */
  | "default"
  /** Configuration resolved a state via the M8 state machine. */
  | "configured-state"
  /** The migration kill switch is engaged — forced to legacy (traffic only). */
  | "kill-switch"
  /** Configuration is present but unparseable / unknown — failed safe to legacy. */
  | "invalid-config"
  /** The context is not in the migration registry — forced to legacy. */
  | "unknown-context"
  /** The state would select a target, but no target is provisioned (Wave 0) — legacy. */
  | "target-not-provisioned";

/** A single, explicit, inspectable routing decision. */
export interface RoutingDecision {
  /** The context key the decision was made for (as supplied, trimmed). */
  context: string;
  /** The request class the decision applies to. */
  requestClass: RequestClass;
  /** The single owner this request is routed to. Never both. */
  authority: RoutingAuthority;
  /** The migration state that informed the decision. */
  migrationState: MigrationState;
  /** True iff the kill switch forced this decision. */
  killSwitchEngaged: boolean;
  /** Why the decision resolved as it did. */
  source: RoutingDecisionSource;
  /** Human/machine readable explanation. */
  reason: string;
}
