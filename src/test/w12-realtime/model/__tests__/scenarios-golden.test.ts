/**
 * @fileoverview W12-S test 11 — Scenario golden determinism, structural validation, and deterministic replay
 * (WAVE12_EXECUTION_BRIEF §4 "W12-S" test 11).
 *
 * Read-only on `contracts/conformance/realtime-game.session-scenarios.v1.golden.json`; never writes to disk.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildScenarioGolden,
  replayScenario,
  serializeScenarioGolden,
  type SessionScenarioGolden,
} from "../../scenarios/build-scenarios.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const GOLDEN_PATH = path.join(REPO_ROOT, "contracts/conformance/realtime-game.session-scenarios.v1.golden.json");

describe("W12-S test 11 — scenario golden determinism & structural check", () => {
  it("build-scenarios.ts is deterministic across two runs and matches the committed golden file", () => {
    const run1 = serializeScenarioGolden();
    const run2 = serializeScenarioGolden();
    expect(run1).toBe(run2);

    expect(fs.existsSync(GOLDEN_PATH)).toBe(true);
    const committed = fs.readFileSync(GOLDEN_PATH, "utf8").replace(/\r\n/g, "\n");
    expect(committed).toBe(run1);
  });

  it("committed golden passes structural validation (array of {name, steps[], expect}) and replays identically", () => {
    const golden = JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf8")) as SessionScenarioGolden;
    expect(golden.contract).toBe("realtime-game.session-scenarios");
    expect(golden.contractVersion).toBe(1);
    expect(Array.isArray(golden.scenarios)).toBe(true);
    expect(golden.scenarios.length).toBeGreaterThanOrEqual(10);

    const names = new Set<string>();
    for (const scenario of golden.scenarios) {
      expect(typeof scenario.name).toBe("string");
      expect(scenario.name.length).toBeGreaterThan(0);
      expect(names.has(scenario.name)).toBe(false);
      names.add(scenario.name);

      expect(Array.isArray(scenario.steps)).toBe(true);
      expect(scenario.steps.length).toBeGreaterThan(0);
      for (const s of scenario.steps) {
        expect(typeof s.nowMs).toBe("number");
        expect(s.input).toBeDefined();
        expect(typeof s.input.type).toBe("string");
      }

      expect(scenario.expect).toBeDefined();
      expect(Array.isArray(scenario.expect.outputs)).toBe(true);
      expect(Array.isArray(scenario.expect.effects)).toBe(true);

      const replayed = replayScenario(scenario);
      expect(replayed).toEqual(scenario.expect);
    }

    expect(golden.scenarios.map((s) => s.name)).toEqual(buildScenarioGolden().scenarios.map((s) => s.name));
  });
});
