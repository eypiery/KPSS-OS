/**
 * W13-C1 (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-3, §4 W13-C1) — Tests (1–5) for the
 * legacy import-edge ratchet (`scripts/w13/legacy-import-edges.ts`).
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  collectLegacyImportEdges,
  compareLegacyImportEdges,
  DEFAULT_EDGE_BASELINE_PATH,
  DEFAULT_REPO_ROOT,
  type LegacyImportEdge,
  type LegacyImportEdgesBaseline,
} from "../../scripts/w13/legacy-import-edges";

const FIXTURE_LEGACY_ROOT = path.resolve(__dirname, "w13-auth-census/legacy-edges");

describe("W13-C1 legacy import edges ratchet", () => {
  it("1. current repo runtime import edges into allowedLegacyFiles (excluding src/db/) equal the baseline", () => {
    const baseline = JSON.parse(
      fs.readFileSync(DEFAULT_EDGE_BASELINE_PATH, "utf-8"),
    ) as LegacyImportEdgesBaseline;
    const current = collectLegacyImportEdges(DEFAULT_REPO_ROOT);

    expect(current).toEqual(baseline.edges);
    const comparison = compareLegacyImportEdges(current, baseline);
    expect(comparison.ok).toBe(true);
    expect(comparison.violations).toEqual([]);
  });

  it("2. fails NEW_LEGACY_EDGE when a runtime route imports src/application/sr.ts", () => {
    const edges = collectLegacyImportEdges(FIXTURE_LEGACY_ROOT);
    const emptyBaseline: LegacyImportEdgesBaseline = { version: 1, edges: [] };

    const comparison = compareLegacyImportEdges(edges, emptyBaseline);
    expect(comparison.ok).toBe(false);
    expect(comparison.violations).toEqual([
      expect.objectContaining({
        code: "NEW_LEGACY_EDGE",
        from: "src/app/api/test/route.ts",
        to: "src/application/sr.ts",
      }),
    ]);
  });

  it("3. fails when a new value name is added to an existing edge", () => {
    const baseEdge: LegacyImportEdge = {
      from: "src/actions/tasks.ts",
      to: "src/application/task-schemas.ts",
      names: ["setTaskStatusSchema"],
      typeOnly: false,
    };
    const expandedEdge: LegacyImportEdge = {
      ...baseEdge,
      names: ["createTaskCore", "setTaskStatusSchema"],
    };

    const comparison = compareLegacyImportEdges([expandedEdge], {
      version: 1,
      edges: [baseEdge],
    });
    expect(comparison.ok).toBe(false);
    expect(comparison.violations[0]).toMatchObject({
      code: "NEW_LEGACY_IMPORT_NAME",
      from: "src/actions/tasks.ts",
      to: "src/application/task-schemas.ts",
    });
  });

  it("4. passes and prints SHRINK when a baseline edge is removed", () => {
    const removedEdge: LegacyImportEdge = {
      from: "src/actions/social/feed.ts",
      to: "src/application/social/feed.ts",
      names: ["FeedPage"],
      typeOnly: true,
    };
    const shrinkLogs: string[] = [];
    const comparison = compareLegacyImportEdges(
      [],
      { version: 1, edges: [removedEdge] },
      (line) => shrinkLogs.push(line),
    );

    expect(comparison.ok).toBe(true);
    expect(shrinkLogs).toEqual([
      "SHRINK src/actions/social/feed.ts -> src/application/social/feed.ts",
    ]);
  });

  it("5. never reports src/db/ imports in fixture or repo edges", () => {
    const fixtureEdges = collectLegacyImportEdges(FIXTURE_LEGACY_ROOT);
    expect(fixtureEdges.some((e) => e.to.startsWith("src/db/"))).toBe(false);

    const repoEdges = collectLegacyImportEdges(DEFAULT_REPO_ROOT);
    expect(repoEdges.some((e) => e.to.startsWith("src/db/"))).toBe(false);
  });
});
