/**
 * @fileoverview W3-N7 — binding the LearnerHome read model to the owner's selected Preparation
 * (`src/lib/preparation/learner-home-scope.ts`). Every row of the decision table, the parallel read, the fail-closed
 * handling of throwing readers, the outcome counters, and the structural M19/M20 fence (no learner-service client, no
 * Preparation key sent anywhere). Synthetic identifiers only.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { generated } from "@kpss/contracts";
import { FIXTURE_PREPARATION, FIXTURE_USER_ID, learnerHomeResponse } from "@/lib/learner-home/__tests__/learner-home-fixtures";
import {
  LEARNER_HOME_SCOPE_OUTCOMES,
  getLearnerHomeScopeCounters,
  readScopedLearnerHome,
  resetLearnerHomeScopeCounters,
  scopeLearnerHome,
} from "../learner-home-scope";
import type { SelectedPreparationResult } from "../selected-preparation";

const OTHER_PREPARATION = "00000000-0000-4000-8000-0000000d7702";

function preparation(id: string): generated.Preparation {
  return {
    id,
    userId: FIXTURE_USER_ID,
    examVersionId: "00000000-0000-4000-8000-0000000d7703",
    curriculumVersionId: "00000000-0000-4000-8000-0000000d7704",
    origin: "migration_baseline",
    createdAt: "2026-10-01T09:00:00Z",
  };
}

const resolved = (id: string): SelectedPreparationResult => ({ kind: "resolved", preparation: preparation(id) });
const HOME = learnerHomeResponse();
const UNRESOLVED_HOME = { ...HOME, preparationId: null };

beforeEach(() => resetLearnerHomeScopeCounters());

describe("W3-N7 — scopeLearnerHome decision table", () => {
  it("the fixture read model is scoped to FIXTURE_PREPARATION (precondition)", () => {
    expect(HOME.preparationId).toBe(FIXTURE_PREPARATION);
  });

  it("adapter disabled: the read model passes through unchanged (Wave 4 behaviour)", () => {
    expect(scopeLearnerHome(HOME, { kind: "disabled" })).toEqual({ home: HOME, outcome: "unscoped" });
    expect(scopeLearnerHome(null, { kind: "disabled" })).toEqual({ home: null, outcome: "read_model_unavailable" });
  });

  it("selection resolved to the read model's Preparation: served (case-insensitive id match)", () => {
    expect(scopeLearnerHome(HOME, resolved(FIXTURE_PREPARATION))).toEqual({ home: HOME, outcome: "match" });
    expect(scopeLearnerHome(HOME, resolved(FIXTURE_PREPARATION.toUpperCase()))).toEqual({ home: HOME, outcome: "match" });
  });

  it("selection resolved to ANOTHER Preparation: fail closed (null), never the other Preparation's tiles", () => {
    expect(scopeLearnerHome(HOME, resolved(OTHER_PREPARATION))).toEqual({ home: null, outcome: "mismatch" });
  });

  it("selection resolved, read model not resolved yet (every tile warming): passed through so the tiles fall back", () => {
    expect(scopeLearnerHome(UNRESOLVED_HOME, resolved(FIXTURE_PREPARATION))).toEqual({ home: UNRESOLVED_HOME, outcome: "unresolved" });
  });

  it("selection resolved, read model unavailable: null", () => {
    expect(scopeLearnerHome(null, resolved(FIXTURE_PREPARATION))).toEqual({ home: null, outcome: "read_model_unavailable" });
  });

  it("the owner's typed `none`: null — read-api's own baseline resolution is not a substitute for a missing selection", () => {
    expect(scopeLearnerHome(HOME, { kind: "none" })).toEqual({ home: null, outcome: "no_selection" });
  });

  it.each([
    ["not_configured"],
    ["transport"],
    ["auth_refused"],
    ["untyped_not_found"],
    ["unexpected_status"],
    ["invalid_response"],
    ["user_mismatch"],
  ] as const)("selection unavailable (%s): null", (reason) => {
    expect(scopeLearnerHome(HOME, { kind: "unavailable", reason })).toEqual({ home: null, outcome: "selection_unavailable" });
  });

  it("selection unauthenticated: null", () => {
    expect(scopeLearnerHome(HOME, { kind: "unauthenticated" })).toEqual({ home: null, outcome: "unauthenticated" });
  });
});

describe("W3-N7 — readScopedLearnerHome", () => {
  it("runs the selection and the read model in parallel (neither waits for the other)", async () => {
    const started: string[] = [];
    let releaseSelection: (r: SelectedPreparationResult) => void = () => undefined;
    let releaseHome: (h: typeof HOME) => void = () => undefined;
    const pending = readScopedLearnerHome({
      resolveSelection: () => {
        started.push("selection");
        return new Promise((r) => (releaseSelection = r));
      },
      readLearnerHome: () => {
        started.push("home");
        return new Promise((r) => (releaseHome = r));
      },
    });
    await Promise.resolve();
    expect(started.sort()).toEqual(["home", "selection"]);
    releaseHome(HOME);
    releaseSelection(resolved(FIXTURE_PREPARATION));
    expect(await pending).toBe(HOME);
  });

  it("a throwing selection resolver fails closed; a throwing read model is unavailable", async () => {
    expect(await readScopedLearnerHome({ resolveSelection: () => Promise.reject(new Error("x")), readLearnerHome: async () => HOME })).toBeNull();
    expect(await readScopedLearnerHome({ resolveSelection: async () => resolved(FIXTURE_PREPARATION), readLearnerHome: () => Promise.reject(new Error("x")) })).toBeNull();
    expect(getLearnerHomeScopeCounters()).toMatchObject({ selection_unavailable: 1, read_model_unavailable: 1 });
  });

  it("counts exactly one outcome per read, and the counters are a copy", async () => {
    await readScopedLearnerHome({ resolveSelection: async () => resolved(FIXTURE_PREPARATION), readLearnerHome: async () => HOME });
    await readScopedLearnerHome({ resolveSelection: async () => resolved(OTHER_PREPARATION), readLearnerHome: async () => HOME });
    await readScopedLearnerHome({ resolveSelection: async () => ({ kind: "none" }), readLearnerHome: async () => HOME });
    await readScopedLearnerHome({ resolveSelection: async () => ({ kind: "disabled" }), readLearnerHome: async () => HOME });
    const snapshot = getLearnerHomeScopeCounters();
    expect(Object.keys(snapshot).sort()).toEqual([...LEARNER_HOME_SCOPE_OUTCOMES].sort());
    expect(snapshot).toMatchObject({ match: 1, mismatch: 1, no_selection: 1, unscoped: 1 });
    snapshot.match = 99;
    expect(getLearnerHomeScopeCounters().match).toBe(1);
  });
});

describe("W3-N7 — the M19/M20 fence holds for the forwarding wiring", () => {
  const ROOT = path.resolve(__dirname, "../../../..");
  const code = readFileSync(path.join(ROOT, "src/lib/preparation/learner-home-scope.ts"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

  it("imports only the contracts types and the adapter: no learner-service client, no transport of its own", () => {
    const imports = [...code.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]).sort();
    expect(imports).toEqual(["./selected-preparation", "@kpss/contracts"]);
    expect(code).not.toMatch(/fetch\(|\/v1\/|progress|planner|exams|analytics|settings-client|api-edge/i);
  });

  it("the dashboard's LearnerHome read is routed through the scope (the adapter has a real production call site)", () => {
    const dashboard = readFileSync(path.join(ROOT, "src/app/(app)/dashboard-data.ts"), "utf8");
    expect(dashboard).toContain('import { readPreparationScopedLearnerHome } from "@/lib/preparation/learner-home-scope";');
    const reader = dashboard.slice(dashboard.indexOf("const getLearnerHomeReadModel = cache("));
    const body = reader.slice(0, reader.indexOf("\n});") + 4);
    expect(body).toContain("return readPreparationScopedLearnerHome(");
    expect(body.match(/readApiServiceClient\.getLearnerHome\(/g)?.length).toBe(2);
    // every read-api read of the dashboard goes through that one reader
    expect(dashboard.match(/readApiServiceClient\.getLearnerHome\(/g)?.length).toBe(2);
  });
});
