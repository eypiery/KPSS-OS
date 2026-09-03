/**
 * @fileoverview W0-C1 — migration routing control plane.
 *
 * Proves: default is legacy · target selection is represented correctly ·
 * unknown / invalid configuration fails safe · no configuration produces a
 * dual-authority (old + new authoritative write) decision.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  MIGRATION_CONTEXT_KEYS,
  MIGRATION_STATES,
  authorityForState,
  parseMigrationRoutingConfig,
  resolveMigrationRoute,
  resolveRoutingDecision,
  resolveRoutingDecisionForContext,
  type MigrationContext,
} from "../index";
import { ENV_MIGRATION_KILL_SWITCH, ENV_MIGRATION_ROUTING } from "../config";

const REQUEST_CLASSES = ["read", "write"] as const;

describe("W0-C1 routing control plane — defaults", () => {
  it("defaults every known context to legacy authority with no configuration", () => {
    for (const context of MIGRATION_CONTEXT_KEYS) {
      for (const requestClass of REQUEST_CLASSES) {
        const decision = resolveRoutingDecision({ context, requestClass });
        expect(decision.authority).toBe("legacy");
        expect(decision.migrationState).toBe("LEGACY_AUTHORITY");
        expect(decision.source).toBe("default");
        expect(decision.killSwitchEngaged).toBe(false);
      }
    }
  });

  it("defaults an unknown / unregistered context to legacy authority", () => {
    const decision = resolveRoutingDecision({ context: "not-a-real-context", requestClass: "write" });
    expect(decision.authority).toBe("legacy");
    expect(decision.source).toBe("unknown-context");
  });

  it("treats an unspecified request class as a write (the conservative choice)", () => {
    const decision = resolveRoutingDecision({ context: "planner" });
    expect(decision.requestClass).toBe("write");
    expect(decision.authority).toBe("legacy");
  });
});

describe("W0-C1 routing control plane — target selection is represented correctly", () => {
  it("the M8 state machine selects the target owner for post-cutover states", () => {
    expect(authorityForState("LEGACY_AUTHORITY", "write")).toBe("legacy");
    expect(authorityForState("SHADOWING", "write")).toBe("legacy");
    expect(authorityForState("SHADOWING", "read")).toBe("legacy"); // shadow ≠ authority
    expect(authorityForState("READY_FOR_CUTOVER", "write")).toBe("legacy");
    expect(authorityForState("TARGET_AUTHORITY", "write")).toBe("target");
    expect(authorityForState("TARGET_AUTHORITY", "read")).toBe("target");
    expect(authorityForState("STABILIZING", "write")).toBe("target");
    expect(authorityForState("LEGACY_READ_ONLY", "read")).toBe("target");
  });

  it("routes to the target ONLY once a target is provisioned (Wave 0 lock)", () => {
    const unprovisioned: MigrationContext = {
      key: "planner",
      label: "Planner",
      legacyOwner: "node:planner-api",
      targetOwner: "spring:planner",
      targetProvisioned: false,
      wave: "W8",
    };
    const provisioned: MigrationContext = { ...unprovisioned, targetProvisioned: true };
    const config = parseMigrationRoutingConfig(JSON.stringify({ planner: "TARGET_AUTHORITY" }));

    const wave0 = resolveRoutingDecisionForContext(unprovisioned, { requestClass: "write", config });
    expect(wave0.authority).toBe("legacy");
    expect(wave0.source).toBe("target-not-provisioned");
    expect(wave0.migrationState).toBe("TARGET_AUTHORITY");

    const laterWave = resolveRoutingDecisionForContext(provisioned, { requestClass: "write", config });
    expect(laterWave.authority).toBe("target");
    expect(laterWave.source).toBe("configured-state");
  });

  it("carries the configured state through even when the decision is legacy", () => {
    const config = parseMigrationRoutingConfig("planner=SHADOWING");
    const decision = resolveRoutingDecision({ context: "planner", requestClass: "write", config });
    expect(decision.migrationState).toBe("SHADOWING");
    expect(decision.authority).toBe("legacy");
    expect(decision.source).toBe("configured-state");
  });
});

describe("W0-C1 routing control plane — invalid configuration fails safe", () => {
  it("treats a wholly unparseable config as invalid and routes legacy", () => {
    const config = parseMigrationRoutingConfig("}{ not json at all ]");
    const decision = resolveRoutingDecision({ context: "learning", requestClass: "write", config });
    expect(decision.authority).toBe("legacy");
    expect(decision.source).toBe("invalid-config");
  });

  it("drops unknown context keys and unknown state names rather than honouring them", () => {
    const config = parseMigrationRoutingConfig(
      JSON.stringify({ planner: "NOT_A_STATE", "ghost-context": "TARGET_AUTHORITY" }),
    );
    expect(config.states.size).toBe(0);
    const decision = resolveRoutingDecision({ context: "planner", requestClass: "write", config });
    expect(decision.authority).toBe("legacy");
  });

  it("MEDIUM-2: mixed config with invalid context or state rejects the WHOLE config (fail-safe)", () => {
    // 1. All-valid config behaves as expected
    const validConfig = parseMigrationRoutingConfig(
      JSON.stringify({ planner: "SHADOWING", learning: "BACKFILLING" }),
    );
    expect(validConfig.malformed).toBe(false);
    expect(validConfig.states.get("planner")).toBe("SHADOWING");
    expect(validConfig.states.get("learning")).toBe("BACKFILLING");

    // 2. Totally malformed JSON -> safe legacy
    const garbageConfig = parseMigrationRoutingConfig("}{ not json at all");
    expect(garbageConfig.malformed).toBe(true);
    expect(garbageConfig.states.size).toBe(0);
    const garbageDecision = resolveRoutingDecision({ context: "planner", requestClass: "read", config: garbageConfig });
    expect(garbageDecision.authority).toBe("legacy");
    expect(garbageDecision.source).toBe("invalid-config");

    // 3. Unknown context mixed with valid target entry -> whole config rejected
    const mixedUnknownContext = parseMigrationRoutingConfig(
      JSON.stringify({ planner: "TARGET_AUTHORITY", "unknown-bogus-context": "SHADOWING" }),
    );
    expect(mixedUnknownContext.malformed).toBe(true);
    expect(mixedUnknownContext.states.size).toBe(0);
    const decisionUnknown = resolveRoutingDecision({ context: "planner", requestClass: "write", config: mixedUnknownContext });
    expect(decisionUnknown.authority).toBe("legacy");
    expect(decisionUnknown.source).toBe("invalid-config");

    // 4. Invalid state mixed with valid target entry -> whole config rejected
    const mixedInvalidState = parseMigrationRoutingConfig(
      JSON.stringify({ planner: "TARGET_AUTHORITY", learning: "INVALID_STATE_VALUE" }),
    );
    expect(mixedInvalidState.malformed).toBe(true);
    expect(mixedInvalidState.states.size).toBe(0);
    const decisionInvalidState = resolveRoutingDecision({ context: "planner", requestClass: "write", config: mixedInvalidState });
    expect(decisionInvalidState.authority).toBe("legacy");
    expect(decisionInvalidState.source).toBe("invalid-config");

    // 5. Invalid value/shape mixed with valid target entry -> whole config rejected
    const mixedInvalidShape = parseMigrationRoutingConfig(
      JSON.stringify({ planner: "TARGET_AUTHORITY", learning: { nested: "object" } }),
    );
    expect(mixedInvalidShape.malformed).toBe(true);
    expect(mixedInvalidShape.states.size).toBe(0);
    const decisionInvalidShape = resolveRoutingDecision({ context: "planner", requestClass: "write", config: mixedInvalidShape });
    expect(decisionInvalidShape.authority).toBe("legacy");
    expect(decisionInvalidShape.source).toBe("invalid-config");

    // 6. No partial target routing survives rejection
    expect(mixedUnknownContext.states.get("planner")).toBeUndefined();
    expect(mixedInvalidState.states.get("planner")).toBeUndefined();
    expect(mixedInvalidShape.states.get("planner")).toBeUndefined();

    // 7. Kill-switch behavior remains dominant even on malformed or target configs
    const killSwitch = { global: true, contexts: new Set<string>(), malformed: false };
    const killDecision = resolveRoutingDecision({
      context: "planner",
      requestClass: "write",
      config: validConfig,
      killSwitch,
    });
    expect(killDecision.authority).toBe("legacy");
    expect(killDecision.killSwitchEngaged).toBe(true);
    expect(killDecision.source).toBe("kill-switch");
  });
});

describe("W0-C1 routing control plane — no dual-authority path exists", () => {
  it("every (context × state × request class × kill-switch) combination resolves to exactly one owner, and to legacy in Wave 0", () => {
    for (const context of MIGRATION_CONTEXT_KEYS) {
      for (const state of MIGRATION_STATES) {
        for (const requestClass of REQUEST_CLASSES) {
          for (const killSwitch of [undefined, { global: true, contexts: new Set<string>(), malformed: false }]) {
            const config = parseMigrationRoutingConfig(JSON.stringify({ [context]: state }));
            const decision = resolveRoutingDecision({ context, requestClass, config, killSwitch });

            // Exactly one owner — the type is an enum, never a set.
            expect(["legacy", "target"]).toContain(decision.authority);
            // Wave 0: no target is provisioned, so authority is ALWAYS legacy.
            expect(decision.authority).toBe("legacy");
          }
        }
      }
    }
  });
});

describe("W0-C1 routing control plane — environment entry point", () => {
  const originalRouting = process.env[ENV_MIGRATION_ROUTING];
  const originalKill = process.env[ENV_MIGRATION_KILL_SWITCH];

  afterEach(() => {
    if (originalRouting === undefined) delete process.env[ENV_MIGRATION_ROUTING];
    else process.env[ENV_MIGRATION_ROUTING] = originalRouting;
    if (originalKill === undefined) delete process.env[ENV_MIGRATION_KILL_SWITCH];
    else process.env[ENV_MIGRATION_KILL_SWITCH] = originalKill;
  });

  it("resolveMigrationRoute reads the live environment and stays legacy in Wave 0", () => {
    process.env[ENV_MIGRATION_ROUTING] = JSON.stringify({ planner: "TARGET_AUTHORITY" });
    delete process.env[ENV_MIGRATION_KILL_SWITCH];

    const decision = resolveMigrationRoute("planner", "write");
    expect(decision.authority).toBe("legacy");
    expect(decision.source).toBe("target-not-provisioned");
  });

  it("resolveMigrationRoute fails safe when the environment value is garbage", () => {
    process.env[ENV_MIGRATION_ROUTING] = "@@@ not parseable @@@";
    const decision = resolveMigrationRoute("planner", "write");
    expect(decision.authority).toBe("legacy");
    expect(decision.source).toBe("invalid-config");
  });
});
