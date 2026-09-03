/**
 * @fileoverview Wave 0 / Batch A integration fix — ONE canonical M8 state vocabulary.
 *
 * Proves, from the runtime-routing side, that:
 *   1. `src/lib/migration/types.ts` -> `MIGRATION_STATES` is the single canonical
 *      nine-state M8 vocabulary.
 *   2. Migration governance (`scripts/check-core-runtime-boundaries.ts`) consumes
 *      that exact array by reference — no independent literal copy.
 *   3. The `authority.ts` M8 rule tables never introduce a non-canonical state.
 *
 * The governance-side counterpart (17-context catalogue, DomainCutoverStatus
 * separation, routing-subset assertion) lives in
 * `src/test/architecture-boundaries.test.ts`.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MIGRATION_STATES,
  authorityForState,
  isMigrationState,
  stateSelectsTarget,
} from "../index";
import { canonicalMigrationStates } from "../../../../scripts/check-core-runtime-boundaries";

const CANONICAL_M8_STATES = [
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

describe("canonical M8 state vocabulary — single source", () => {
  it("MIGRATION_STATES is exactly the canonical nine, in canonical order", () => {
    expect([...MIGRATION_STATES]).toEqual([...CANONICAL_M8_STATES]);
  });

  it("migration governance consumes the SAME array instance (no independent copy)", () => {
    expect(canonicalMigrationStates).toBe(MIGRATION_STATES);
  });

  it("isMigrationState accepts every canonical value and rejects near-misses", () => {
    for (const state of CANONICAL_M8_STATES) {
      expect(isMigrationState(state)).toBe(true);
    }
    for (const notState of ["", "SEALED", "HALF_MIGRATED", "legacy_authority", "TARGET"]) {
      expect(isMigrationState(notState)).toBe(false);
    }
  });
});

describe("no second independent nine-state literal in the migration namespace", () => {
  const migrationDir = path.resolve(__dirname, "..");
  // Files that legitimately name state values: the vocabulary itself, plus the
  // M8 rule tables (a bounded SUBSET, never all nine).
  const filesThatMayNameStates = new Set(["types.ts", "authority.ts"]);

  it("types.ts is the only file holding a full canonical-state array", () => {
    const offenders: string[] = [];
    for (const file of ["contexts.ts", "kill-switch.ts", "config.ts", "routing.ts", "index.ts"]) {
      const source = readFileSync(path.join(migrationDir, file), "utf-8");
      const namedStates = CANONICAL_M8_STATES.filter((state) => source.includes(state));
      // A consumer file may reference at most an incidental state name (e.g. the
      // default); it must never re-enumerate the whole vocabulary.
      if (namedStates.length >= CANONICAL_M8_STATES.length - 1) {
        offenders.push(`${file} names ${namedStates.length} canonical states`);
      }
    }
    expect(offenders).toEqual([]);
    expect(filesThatMayNameStates.size).toBe(2);
  });

  it("authority.ts rule tables only ever reference canonical states", () => {
    const source = readFileSync(path.join(migrationDir, "authority.ts"), "utf-8");
    const quoted = [...source.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
    for (const token of quoted) {
      expect(isMigrationState(token), `${token} must be a canonical M8 state`).toBe(true);
    }
  });
});

describe("authority.ts M8 rule tables stay within the vocabulary", () => {
  it("every state authorityForState() can be asked about is canonical, and Wave-0 defaults hold", () => {
    for (const state of MIGRATION_STATES) {
      const write = authorityForState(state, "write");
      const read = authorityForState(state, "read");
      expect(["legacy", "target"]).toContain(write);
      expect(["legacy", "target"]).toContain(read);
    }
    // Pre-cutover states never select the target.
    for (const state of ["LEGACY_AUTHORITY", "TARGET_BOOTSTRAPPING", "BACKFILLING", "SHADOWING", "READY_FOR_CUTOVER"] as const) {
      expect(stateSelectsTarget(state)).toBe(false);
    }
    // Post-cutover states do.
    for (const state of ["TARGET_AUTHORITY", "STABILIZING", "LEGACY_READ_ONLY", "LEGACY_RETIRED"] as const) {
      expect(stateSelectsTarget(state)).toBe(true);
    }
  });
});
