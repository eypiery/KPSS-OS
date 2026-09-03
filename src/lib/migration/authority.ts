/**
 * @fileoverview Migration state -> authority resolution.
 *
 * Wave 0 / W0-C1. Encodes the "Writes go to / Reads go to" columns of the
 * canonical M8 state table (MIGRATION_ROADMAP §M8). A state resolves to exactly
 * one owner for a given request class — there is no state in which both the
 * legacy and the target owner are authoritative.
 */

import type { MigrationState, RequestClass, RoutingAuthority } from "./types";

/**
 * States in which the TARGET owner holds write authority (M8: "Writes go to →
 * new"). Everything earlier keeps writes on the legacy owner.
 */
const TARGET_WRITE_STATES: ReadonlySet<MigrationState> = new Set([
  "TARGET_AUTHORITY",
  "STABILIZING",
  "LEGACY_READ_ONLY",
  "LEGACY_RETIRED",
]);

/**
 * States in which an authoritative READ is served by the target owner (M8:
 * "Reads go to → new"). `SHADOWING` explicitly keeps authoritative reads on the
 * legacy owner — the target is compared, not trusted.
 */
const TARGET_READ_STATES: ReadonlySet<MigrationState> = new Set([
  "TARGET_AUTHORITY",
  "STABILIZING",
  "LEGACY_READ_ONLY",
  "LEGACY_RETIRED",
]);

/**
 * The owner that a given migration state selects for a request class, per the
 * M8 table. This is the *intended* selection; the routing control plane still
 * applies the Wave 0 "no unprovisioned target" and kill-switch guards on top.
 */
export function authorityForState(
  state: MigrationState,
  requestClass: RequestClass,
): RoutingAuthority {
  const targetStates = requestClass === "read" ? TARGET_READ_STATES : TARGET_WRITE_STATES;
  return targetStates.has(state) ? "target" : "legacy";
}

/**
 * True iff a state ever selects the target for either request class. Useful for
 * asserting "this configuration cannot move authority" in tests.
 */
export function stateSelectsTarget(state: MigrationState): boolean {
  return authorityForState(state, "read") === "target" || authorityForState(state, "write") === "target";
}
