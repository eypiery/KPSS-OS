/**
 * @fileoverview W0-C2 — migration kill switch (MIGRATION_ROADMAP §M10).
 *
 * Proves: the kill switch overrides target selection · forces legacy traffic ·
 * disabling it restores normal routing selection · behaviour is context-scoped ·
 * malformed state prefers the safe legacy path.
 */

import { describe, expect, it } from "vitest";
import {
  DISENGAGED_KILL_SWITCH,
  isKillSwitchEngaged,
  parseKillSwitch,
  parseMigrationRoutingConfig,
  resolveRoutingDecision,
  resolveRoutingDecisionForContext,
  type MigrationContext,
} from "../index";

const PROVISIONED_PLANNER: MigrationContext = {
  key: "planner",
  label: "Planner",
  legacyOwner: "node:planner-api",
  targetOwner: "spring:planner",
  targetProvisioned: true, // hypothetical later-wave state, to prove the override
  wave: "W8",
};

describe("parseKillSwitch", () => {
  it("is disengaged when unset, empty, or explicitly off", () => {
    for (const raw of [undefined, null, "", "   ", "false", "0", "off", "none"]) {
      expect(parseKillSwitch(raw)).toEqual(DISENGAGED_KILL_SWITCH);
    }
  });

  it("engages globally for wildcard / truthy tokens", () => {
    for (const raw of ["*", "all", "true", "1", "ON"]) {
      const cfg = parseKillSwitch(raw);
      expect(cfg.global).toBe(true);
      expect(cfg.malformed).toBe(false);
    }
  });

  it("engages a specific set of contexts from a list", () => {
    const cfg = parseKillSwitch("planner, learning");
    expect(cfg.global).toBe(false);
    expect([...cfg.contexts].sort()).toEqual(["learning", "planner"]);
  });

  it("keeps the recognised contexts and flags the junk in a mixed list", () => {
    const cfg = parseKillSwitch("planner, not-a-context");
    expect([...cfg.contexts]).toEqual(["planner"]);
    expect(cfg.malformed).toBe(true);
  });

  it("fails safe to a GLOBAL engage when the value is present but wholly unusable", () => {
    const cfg = parseKillSwitch("$$$ garbage $$$");
    expect(cfg.global).toBe(true);
    expect(cfg.malformed).toBe(true);
  });
});

describe("isKillSwitchEngaged — context scoping", () => {
  it("a scoped switch engages only the named contexts", () => {
    const cfg = parseKillSwitch("planner");
    expect(isKillSwitchEngaged("planner", cfg)).toBe(true);
    expect(isKillSwitchEngaged("learning", cfg)).toBe(false);
  });

  it("a global switch engages every context", () => {
    const cfg = parseKillSwitch("*");
    expect(isKillSwitchEngaged("planner", cfg)).toBe(true);
    expect(isKillSwitchEngaged("assessment", cfg)).toBe(true);
  });
});

describe("kill switch inside a routing decision", () => {
  const targetConfig = parseMigrationRoutingConfig(
    JSON.stringify({ planner: "TARGET_AUTHORITY", learning: "TARGET_AUTHORITY" }),
  );

  it("overrides an otherwise-target selection and forces legacy", () => {
    const withoutKill = resolveRoutingDecisionForContext(PROVISIONED_PLANNER, {
      requestClass: "write",
      config: targetConfig,
    });
    expect(withoutKill.authority).toBe("target"); // baseline: would route to target

    const withKill = resolveRoutingDecisionForContext(PROVISIONED_PLANNER, {
      requestClass: "write",
      config: targetConfig,
      killSwitch: parseKillSwitch("planner"),
    });
    expect(withKill.authority).toBe("legacy");
    expect(withKill.killSwitchEngaged).toBe(true);
    expect(withKill.source).toBe("kill-switch");
  });

  it("is context-scoped: engaging planner does not affect learning", () => {
    const killPlanner = parseKillSwitch("planner");

    const planner = resolveRoutingDecision({ context: "planner", requestClass: "write", config: targetConfig, killSwitch: killPlanner });
    const learning = resolveRoutingDecision({ context: "learning", requestClass: "write", config: targetConfig, killSwitch: killPlanner });

    expect(planner.killSwitchEngaged).toBe(true);
    expect(learning.killSwitchEngaged).toBe(false);
    // Both still legacy in Wave 0 (no target provisioned), but for different reasons.
    expect(planner.source).toBe("kill-switch");
    expect(learning.source).toBe("target-not-provisioned");
  });

  it("disabling the kill switch restores the normal routing selection", () => {
    const engaged = resolveRoutingDecisionForContext(PROVISIONED_PLANNER, {
      requestClass: "write",
      config: targetConfig,
      killSwitch: parseKillSwitch("planner"),
    });
    expect(engaged.authority).toBe("legacy");

    const released = resolveRoutingDecisionForContext(PROVISIONED_PLANNER, {
      requestClass: "write",
      config: targetConfig,
      killSwitch: parseKillSwitch("false"),
    });
    expect(released.authority).toBe("target");
    expect(released.killSwitchEngaged).toBe(false);
  });

  it("a malformed kill-switch value forces legacy everywhere (safe path)", () => {
    const decision = resolveRoutingDecisionForContext(PROVISIONED_PLANNER, {
      requestClass: "write",
      config: targetConfig,
      killSwitch: parseKillSwitch("###"),
    });
    expect(decision.authority).toBe("legacy");
    expect(decision.killSwitchEngaged).toBe(true);
  });
});
