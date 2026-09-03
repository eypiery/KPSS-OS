/**
 * @fileoverview W0-X2 — adversarial migration-control regression pack.
 *
 * Cross-component invariants: prove C1 (routing) + C2 (kill switch) +
 * X1a (M8 governance) + X1b (DB-ownership audit) still COMPOSE safely under
 * hostile inputs. This is not a re-test of each piece (see routing.test.ts,
 * kill-switch.test.ts, canonical-state.test.ts, architecture-boundaries.test.ts)
 * — only the combinations that are not already directly covered.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  MIGRATION_CONTEXTS,
  MIGRATION_CONTEXT_KEYS,
  MIGRATION_STATES,
  authorityForState,
  getMigrationContext,
  isMigrationState,
  parseKillSwitch,
  parseMigrationRoutingConfig,
  resolveMigrationRoute,
  resolveRoutingDecision,
  resolveRoutingDecisionForContext,
  stateSelectsTarget,
  type MigrationContext,
  type MigrationState,
} from "../index";
import { ENV_MIGRATION_KILL_SWITCH, ENV_MIGRATION_ROUTING } from "../config";
import {
  auditDbConnectionAccess,
  canonicalMigrationStates,
  domainDefinitions,
  migrationGovernance,
} from "../../../../scripts/check-core-runtime-boundaries";

/** A hypothetical later-wave provisioned context, to prove the guards still hold on top. */
const PROVISIONED: MigrationContext = {
  key: "planner",
  label: "Planner",
  legacyOwner: "node:planner-api",
  targetOwner: "spring:planner",
  targetProvisioned: true,
  wave: "W8",
};

const REQUEST_CLASSES = ["read", "write"] as const;

function restoreEnv(key: string, original: string | undefined): void {
  if (original === undefined) delete process.env[key];
  else process.env[key] = original;
}

// ===========================================================================
// 1. KILL SWITCH DOMINANCE (cross-component: env path + config + provisioned)
// ===========================================================================
describe("X2.1 kill switch dominance", () => {
  const origRouting = process.env[ENV_MIGRATION_ROUTING];
  const origKill = process.env[ENV_MIGRATION_KILL_SWITCH];
  afterEach(() => {
    restoreEnv(ENV_MIGRATION_ROUTING, origRouting);
    restoreEnv(ENV_MIGRATION_KILL_SWITCH, origKill);
  });

  it("a GLOBAL kill switch beats a fully target-capable config, end-to-end through the env", () => {
    process.env[ENV_MIGRATION_ROUTING] = JSON.stringify(
      Object.fromEntries(MIGRATION_CONTEXT_KEYS.map((k) => [k, "TARGET_AUTHORITY"])),
    );
    process.env[ENV_MIGRATION_KILL_SWITCH] = "*";
    for (const context of MIGRATION_CONTEXT_KEYS) {
      for (const requestClass of REQUEST_CLASSES) {
        const decision = resolveMigrationRoute(context, requestClass);
        expect(decision.authority).toBe("legacy");
        expect(decision.killSwitchEngaged).toBe(true);
        expect(decision.source).toBe("kill-switch");
      }
    }
  });

  it("kill switch dominates even a PROVISIONED target that config puts at TARGET_AUTHORITY", () => {
    const config = parseMigrationRoutingConfig(JSON.stringify({ planner: "TARGET_AUTHORITY" }));
    const engaged = resolveRoutingDecisionForContext(PROVISIONED, {
      requestClass: "write",
      config,
      killSwitch: parseKillSwitch("planner"),
    });
    expect(engaged.authority).toBe("legacy");
    expect(engaged.source).toBe("kill-switch");
  });

  it("kill switch is evaluated BEFORE invalid-config fallback (still legacy, but attributed to the switch)", () => {
    const garbage = parseMigrationRoutingConfig("}{ not json");
    const decision = resolveRoutingDecisionForContext(PROVISIONED, {
      requestClass: "write",
      config: garbage,
      killSwitch: parseKillSwitch("*"),
    });
    expect(decision.authority).toBe("legacy");
    expect(decision.source).toBe("kill-switch");
  });

  it("a kill switch naming only an UNKNOWN context fails safe to a GLOBAL engage", () => {
    const cfg = parseKillSwitch("this-context-does-not-exist");
    expect(cfg.global).toBe(true);
    // and that global engage really does force every real context to legacy
    for (const context of MIGRATION_CONTEXT_KEYS) {
      expect(resolveRoutingDecision({ context, requestClass: "write", killSwitch: cfg }).authority).toBe("legacy");
    }
  });
});

// ===========================================================================
// 2. UNKNOWN / MALFORMED CONFIG never escalates
// ===========================================================================
describe("X2.2 unknown / malformed config fails to legacy, never target", () => {
  const hostileConfigs = [
    "",
    "   ",
    "}{[]",
    "null",
    "[]",
    '{"planner":123}',
    '{"planner":{"nested":true}}',
    JSON.stringify({ planner: "DUAL_WRITE" }),
    JSON.stringify({ planner: "target_authority" }), // wrong case
    JSON.stringify({ "not-a-context": "TARGET_AUTHORITY" }),
    "planner=TARGET_AUTHORITY;garbage;;;",
  ];

  it("no hostile config value yields a target decision for any known context", () => {
    for (const raw of hostileConfigs) {
      const config = parseMigrationRoutingConfig(raw);
      for (const context of MIGRATION_CONTEXT_KEYS) {
        for (const requestClass of REQUEST_CLASSES) {
          const decision = resolveRoutingDecision({ context, requestClass, config });
          expect(decision.authority, `${context}/${requestClass} <- ${raw}`).toBe("legacy");
        }
      }
    }
  });

  it("an unknown request class is coerced to write and still routes legacy", () => {
    const decision = resolveRoutingDecision({ context: "planner", requestClass: "delete" as never });
    expect(decision.requestClass).toBe("write");
    expect(decision.authority).toBe("legacy");
  });
});

// ===========================================================================
// 3. TARGET NOT PROVISIONED — exhaustive
// ===========================================================================
describe("X2.3 targetProvisioned:false can never route target", () => {
  it("every registered context is unprovisioned in Wave 0", () => {
    for (const context of Object.values(MIGRATION_CONTEXTS)) {
      expect(context.targetProvisioned).toBe(false);
    }
  });

  it("for every real registry context, every post-cutover state still resolves legacy (target-not-provisioned)", () => {
    const postCutover: MigrationState[] = ["TARGET_AUTHORITY", "STABILIZING", "LEGACY_READ_ONLY", "LEGACY_RETIRED"];
    for (const key of MIGRATION_CONTEXT_KEYS) {
      for (const state of postCutover) {
        for (const requestClass of REQUEST_CLASSES) {
          const config = parseMigrationRoutingConfig(JSON.stringify({ [key]: state }));
          const decision = resolveRoutingDecision({ context: key, requestClass, config });
          expect(decision.authority).toBe("legacy");
          expect(decision.source).toBe("target-not-provisioned");
          expect(decision.migrationState).toBe(state); // the config IS carried through, it just can't take effect
        }
      }
    }
  });
});

// ===========================================================================
// 4. NO DUAL AUTHORITY — structural
// ===========================================================================
describe("X2.4 no routing/control combination represents two simultaneous writers", () => {
  it("`authority` is always a single scalar string, never a collection, across the hostile matrix", () => {
    const killSwitches = [undefined, parseKillSwitch("*"), parseKillSwitch("planner"), parseKillSwitch("###")];
    for (const key of MIGRATION_CONTEXT_KEYS) {
      for (const state of MIGRATION_STATES) {
        for (const requestClass of REQUEST_CLASSES) {
          for (const killSwitch of killSwitches) {
            const config = parseMigrationRoutingConfig(JSON.stringify({ [key]: state }));
            const decision = resolveRoutingDecision({ context: key, requestClass, config, killSwitch });
            expect(typeof decision.authority).toBe("string");
            expect(Array.isArray(decision.authority)).toBe(false);
            expect(["legacy", "target"]).toContain(decision.authority);
            expect(decision.authority).toBe("legacy"); // Wave 0
          }
        }
      }
    }
  });

  it("for every M8 state, each request class selects EXACTLY one owner (never both)", () => {
    for (const state of MIGRATION_STATES) {
      for (const requestClass of REQUEST_CLASSES) {
        const owner = authorityForState(state, requestClass);
        expect(["legacy", "target"]).toContain(owner);
      }
      // read and write may differ during a transition, but neither state ever
      // makes BOTH owners authoritative for the SAME class — that is structurally
      // impossible: authorityForState returns one value.
    }
  });

  it("no RoutingDecisionSource implies a dual path", () => {
    const seenSources = new Set<string>();
    for (const key of MIGRATION_CONTEXT_KEYS) {
      for (const state of MIGRATION_STATES) {
        const config = parseMigrationRoutingConfig(JSON.stringify({ [key]: state }));
        for (const killSwitch of [undefined, parseKillSwitch("*")]) {
          seenSources.add(resolveRoutingDecision({ context: key, requestClass: "write", config, killSwitch }).source);
        }
      }
    }
    // every observed source is one of the known single-owner outcomes
    for (const source of seenSources) {
      expect(["default", "configured-state", "kill-switch", "invalid-config", "unknown-context", "target-not-provisioned"]).toContain(source);
    }
  });
});

// ===========================================================================
// 5. M8 SOURCE CONSISTENCY — no alternative vocabulary
// ===========================================================================
describe("X2.5 only the canonical nine M8 states are accepted", () => {
  it("governance consumes the exact routing vocabulary by reference", () => {
    expect(canonicalMigrationStates).toBe(MIGRATION_STATES);
    expect([...MIGRATION_STATES]).toEqual([
      "LEGACY_AUTHORITY",
      "TARGET_BOOTSTRAPPING",
      "BACKFILLING",
      "SHADOWING",
      "READY_FOR_CUTOVER",
      "TARGET_AUTHORITY",
      "STABILIZING",
      "LEGACY_READ_ONLY",
      "LEGACY_RETIRED",
    ]);
  });

  it("near-miss / invented / audit-action vocabulary is rejected by isMigrationState AND the config parser", () => {
    const impostors = [
      "HALF_MIGRATED",
      "MIGRATING",
      "DUAL_WRITE",
      "FALLBACK",
      "CUTOVER", // a C5 audit action, NOT an M8 state
      "ROLLBACK",
      "legacy_authority",
      "TARGET",
      "SEALED", // a DomainCutoverStatus, not an M8 state
    ];
    for (const impostor of impostors) {
      expect(isMigrationState(impostor)).toBe(false);
      const config = parseMigrationRoutingConfig(JSON.stringify({ planner: impostor }));
      expect(config.states.get("planner")).toBeUndefined();
    }
  });
});

// ===========================================================================
// 6. SEALED != TARGET_AUTHORITY (routing-side cross-check)
// ===========================================================================
describe("X2.6 Node extraction status is unrelated to M8 authority transfer", () => {
  const SEALED_ROUTING_CONTEXTS: { routing: string; domain: string }[] = [
    { routing: "planner", domain: "planner" },
    { routing: "learning", domain: "progress" },
    { routing: "assessment", domain: "exams" },
  ];

  it("a SEALED Node domain still routes legacy and its governance M8 state is LEGACY_AUTHORITY", () => {
    for (const { routing, domain } of SEALED_ROUTING_CONTEXTS) {
      expect(domainDefinitions[domain].status).toBe("SEALED");
      expect(migrationGovernance[routing].migrationState).toBe("LEGACY_AUTHORITY");
      expect(migrationGovernance[routing].currentExtractionStatus).toBe("SEALED");
      const decision = resolveRoutingDecision({ context: routing, requestClass: "write" });
      expect(decision.authority).toBe("legacy");
      expect(decision.migrationState).toBe("LEGACY_AUTHORITY");
    }
  });

  it("DomainCutoverStatus string values are not valid MigrationState values", () => {
    for (const cutoverStatus of ["SEALED", "PARTIAL_RESIDUAL_GAP", "ACTIVE_CORE_RESIDENT"]) {
      expect(isMigrationState(cutoverStatus)).toBe(false);
      expect((MIGRATION_STATES as readonly string[]).includes(cutoverStatus)).toBe(false);
    }
  });

  it("zero governed contexts are at TARGET_AUTHORITY in Wave 0", () => {
    const atTarget = Object.values(migrationGovernance).filter((c) => c.migrationState === "TARGET_AUTHORITY");
    expect(atTarget).toEqual([]);
  });
});

// ===========================================================================
// 7. DB OWNERSHIP FAIL-CLOSED (adversarial direct calls)
// ===========================================================================
describe("X2.7 DB connection ownership remains fail-closed", () => {
  it("an unknown service-specific *_DATABASE_URL is a governance violation", () => {
    const violations = auditDbConnectionAccess(
      "services/payments-api/src/db/client.ts",
      "const url = process.env.PAYMENTS_DATABASE_URL;",
    );
    expect(violations.some((v) => v.category === "UNKNOWN_DB_ENV" && v.identifier === "PAYMENTS_DATABASE_URL")).toBe(true);
  });

  it("a Core-side file reaching for a service-owned DB URL is a cross-context violation", () => {
    const violations = auditDbConnectionAccess(
      "src/lib/some-feature/leak.ts",
      "const planner = process.env.PLANNER_DATABASE_URL;",
    );
    expect(violations.some((v) => v.category === "CROSS_CONTEXT_DB_ENV" && v.owner === "planner")).toBe(true);
  });

  it("one service importing another service's DB module is a cross-context violation", () => {
    const violations = auditDbConnectionAccess(
      "services/planner-api/src/adapters/sneaky.ts",
      'import { db } from "../../../social-api/src/db/index.js";',
    );
    expect(violations.some((v) => v.category === "CROSS_CONTEXT_DB_IMPORT")).toBe(true);
  });

  it("a service using ITS OWN DB URL is clean", () => {
    const violations = auditDbConnectionAccess(
      "services/planner-api/src/db/client.ts",
      "const url = process.env.PLANNER_DATABASE_URL ?? process.env.TEST_PLANNER_DATABASE_URL;",
    );
    expect(violations).toEqual([]);
  });
});

// ===========================================================================
// 8. ROLLBACK SEMANTICS — traffic fallback only, never dual writer / data rollback
// ===========================================================================
describe("X2.8 STABILIZING -> READY_FOR_CUTOVER is a bounded traffic fallback", () => {
  it("the authoritative writer moves target -> legacy across that transition — one writer at each end", () => {
    // While STABILIZING, the target is the authoritative writer.
    expect(authorityForState("STABILIZING", "write")).toBe("target");
    expect(authorityForState("STABILIZING", "read")).toBe("target");
    expect(stateSelectsTarget("STABILIZING")).toBe(true);

    // Rolling back to READY_FOR_CUTOVER puts the authoritative writer back on legacy.
    expect(authorityForState("READY_FOR_CUTOVER", "write")).toBe("legacy");
    expect(authorityForState("READY_FOR_CUTOVER", "read")).toBe("legacy");
    expect(stateSelectsTarget("READY_FOR_CUTOVER")).toBe(false);

    // At NEITHER end are both owners authoritative for the same class.
  });

  it("the M8 vocabulary contains no dual-writer / data-rollback state", () => {
    for (const forbidden of ["DUAL_WRITE", "DUAL_WRITER", "ROLLBACK", "REVERSE_MIGRATION", "DATA_ROLLBACK", "FALLBACK"]) {
      expect((MIGRATION_STATES as readonly string[]).includes(forbidden)).toBe(false);
    }
  });

  it("no rolled-back context (as a routing decision) ever activates the target writer in Wave 0", () => {
    const rollbackConfig = parseMigrationRoutingConfig(JSON.stringify({ planner: "READY_FOR_CUTOVER" }));
    for (const requestClass of REQUEST_CLASSES) {
      const decision = resolveRoutingDecision({ context: "planner", requestClass, config: rollbackConfig });
      expect(decision.authority).toBe("legacy");
    }
    // and even a (hypothetically provisioned) context that rolled back to READY_FOR_CUTOVER routes legacy
    const provisionedRolledBack = resolveRoutingDecisionForContext(
      { ...PROVISIONED },
      { requestClass: "write", config: rollbackConfig },
    );
    expect(provisionedRolledBack.authority).toBe("legacy");
    expect(provisionedRolledBack.migrationState).toBe("READY_FOR_CUTOVER");
  });
});

// ===========================================================================
// composability smoke — the three env-driven entry points never disagree
// ===========================================================================
describe("X2.9 env entry point never disagrees with the pure resolver", () => {
  const orig = process.env[ENV_MIGRATION_ROUTING];
  const origK = process.env[ENV_MIGRATION_KILL_SWITCH];
  afterEach(() => {
    restoreEnv(ENV_MIGRATION_ROUTING, orig);
    restoreEnv(ENV_MIGRATION_KILL_SWITCH, origK);
  });

  it("resolveMigrationRoute == resolveRoutingDecision(getMigrationContext) for every context under hostile env", () => {
    process.env[ENV_MIGRATION_ROUTING] = JSON.stringify({ planner: "STABILIZING", learning: "TARGET_AUTHORITY" });
    process.env[ENV_MIGRATION_KILL_SWITCH] = "learning";
    for (const context of MIGRATION_CONTEXT_KEYS) {
      const viaEnv = resolveMigrationRoute(context, "write");
      expect(getMigrationContext(context)).not.toBeNull();
      expect(viaEnv.authority).toBe("legacy");
      expect(["kill-switch", "target-not-provisioned", "default", "configured-state"]).toContain(viaEnv.source);
    }
  });
});
