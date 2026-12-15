/**
 * W13-CG (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-6, D-W13-15, §4 W13-CG) — Wave 13 retirement invariants.
 *
 * Enforces:
 *   - every `migrationGovernance` context remains `LEGACY_AUTHORITY`;
 *   - `daily_metrics` in `residualCoreTables` keeps `removable: true`;
 *   - `domain_outbox` in `residualCoreTables` stays `ACTIVE_RESIDUAL` (C1);
 *   - `node-event-backbone` in `dbConnectionOwnership` owns `["EVENT_BACKBONE_DATABASE_URL"]` (D-W13-15).
 *
 * Intentionally does NOT inspect `notes` or `currentAuthority` strings (each wave's O slice owns them).
 */

import { describe, expect, it } from "vitest";
import {
  allServiceDbUrls,
  dbConnectionOwnership,
  migrationGovernance,
  residualCoreTables,
} from "../../scripts/check-core-runtime-boundaries";

describe("W13-CG retirement invariants (D-W13-6, D-W13-15)", () => {
  it("1. asserts every migrationGovernance context remains LEGACY_AUTHORITY", () => {
    const entries = Object.entries(migrationGovernance);
    expect(entries.length).toBeGreaterThanOrEqual(17);

    for (const [contextKey, context] of entries) {
      expect(context.migrationState, `context '${contextKey}' must stay LEGACY_AUTHORITY`).toBe(
        "LEGACY_AUTHORITY",
      );
    }
  });

  it("2. asserts daily_metrics keeps removable: true and domain_outbox stays ACTIVE_RESIDUAL (C1)", () => {
    expect(residualCoreTables.daily_metrics).toMatchObject({
      classification: "LEGACY_PHYSICAL_COMPATIBILITY",
      removable: true,
    });
    expect(residualCoreTables.domain_outbox).toMatchObject({
      classification: "ACTIVE_RESIDUAL",
    });
  });

  it("3. asserts node-event-backbone owns exactly EVENT_BACKBONE_DATABASE_URL (D-W13-15)", () => {
    const backboneOwner = dbConnectionOwnership.find(
      (owner) => owner.ownerKey === "node-event-backbone",
    );

    expect(backboneOwner).toBeDefined();
    expect(backboneOwner!.envVars).toEqual(["EVENT_BACKBONE_DATABASE_URL"]);
    expect(allServiceDbUrls).toContain("EVENT_BACKBONE_DATABASE_URL");
  });
});
