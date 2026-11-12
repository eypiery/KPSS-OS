/**
 * @fileoverview Focused contract tests for the Wave 2 W2-A Account Lifecycle
 * Stage-1 neutral contract surface (MIGRATION_ROADMAP §M12.4 Stage 1 —
 * "Account Lifecycle contract + account.* events defined + contract tests green").
 *
 * W2-A is CONTRACT-FIRST: these tests prove the canonical contract exists and is
 * correct WITHOUT any executable Account Lifecycle business context. They assert
 * the canonical standing wire values, that Supabase Auth stays the identity
 * authority (§FTA7), that only canonically-required commands / events were
 * introduced, that the M9.2 enriched EventEnvelope is reused (no second
 * envelope), that no credential / ke_role / identity-storage coupling leaked in,
 * and that the Spring business-context count is still exactly zero.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { promises as fs } from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import { bundleSchema } from "../../../../contracts/codegen/bundle.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { buildIR } from "../../../../contracts/codegen/ir.mjs";
import {
  auditGenerated,
  generateRelative,
  REPO_ROOT,
} from "../../../../contracts/codegen/generate.mjs";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

// --- canonical constants ----------------------------------------------------

const CANONICAL_STANDING_STATES = ["active", "suspended", "pending_deletion", "terminated"] as const;
const FTA6_STATUS_CHANGE_DISCRIMINATOR = ["suspended", "reactivated", "deletion_requested", "terminated"] as const;

const ACCOUNT_STANDING = "shared/account-standing.v1.json";
const ACCOUNT_REGISTERED = "events/account-registered.v1.json";
const ACCOUNT_STATUS_CHANGED = "events/account-status-changed.v1.json";
const ACCOUNT_DELETION_REQUESTED = "events/account-deletion-requested.v1.json";
// W2-OWN-1 / W2-OWN-2 (decided 2026-11-11 by delegated owner authority).
const ACCOUNT_DELETION_CANCELLED = "events/account-deletion-cancelled.v1.json";
const ACCOUNT_RESTRICTIONS_CHANGED = "events/account-restrictions-changed.v1.json";
const W2_OWN_RESTRICTIONS = ["global_lock", "step_up_required"] as const;
const CMD_REQUEST_DELETION = "commands/account.request-deletion.v1.json";
const CMD_SUSPEND = "commands/account.suspend.v1.json";
const CMD_REACTIVATE = "commands/account.reactivate.v1.json";

const ACCOUNT_MODULES = [
  ACCOUNT_STANDING,
  ACCOUNT_REGISTERED,
  ACCOUNT_STATUS_CHANGED,
  ACCOUNT_DELETION_REQUESTED,
  ACCOUNT_DELETION_CANCELLED,
  ACCOUNT_RESTRICTIONS_CHANGED,
  CMD_REQUEST_DELETION,
  CMD_SUSPEND,
  CMD_REACTIVATE,
];

const id = (rel: string) => `https://contracts.kpss-os.dev/schema/${rel}`;
const UUID_A = "00000000-0000-4000-8000-000000000001";
const UUID_B = "00000000-0000-4000-8000-000000000002";
const GOOD_TRACEPARENT = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

/** A well-formed strict-enriched account.* event for a given eventType + payload. */
function enrichedEvent(type: string, payload: unknown, over: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = {
    eventId: UUID_A,
    type,
    version: "1.0.0",
    occurredAt: "2026-09-09T12:00:00.000Z",
    traceId: "root_op-1",
    producer: "kpss-account-lifecycle",
    payload,
    correlationId: "root_op-1",
    causationId: null,
    aggregateType: "account",
    aggregateId: UUID_B,
  };
  // account.status.changed is a genuinely ordered per-account stream (§C10 / §FTA41) —
  // `aggregateVersion` (the "status version") is a REQUIRED field on this concrete contract.
  if (type === "account.status.changed") base.aggregateVersion = 7;
  return { ...base, ...over };
}

// ==========================================================================

describe("W2-A Account Lifecycle — canonical registry + coverage", () => {
  it("all seven Stage-1 modules + the two W2-OWN events are registered with canonical $id + Draft 2020-12", async () => {
    const reg = await loadRegistry();
    for (const rel of ACCOUNT_MODULES) {
      const mod = reg.byId.get(id(rel));
      expect(mod, `${rel} must be a registered canonical resource`).toBeDefined();
      expect(mod!.doc.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
      expect(mod!.doc.$id).toBe(id(rel));
    }
  });

  it("the complete graph (incl. the account contracts) still resolves under a standards Draft 2020-12 resolver", async () => {
    const { def } = await resolveGraph();
    // a spot resolution across the new cross-resource $ref (event payload -> shared standing enum)
    const evt = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedEvent");
    expect(typeof evt).toBe("function");
  });

  it("introduces ONLY the canonically-required Stage-1 contracts — no speculative account.* surface", async () => {
    const accountEntries = NEUTRAL_CONTRACT_MANIFEST.filter((e) => e.name.startsWith("account."));
    expect(accountEntries.map((e) => `${e.kind}:${e.name}`).sort()).toEqual([
      "command:account.reactivateAccount", // §M12.4 Stage 6 "admin suspend/reactivate flows" + §FTA6 `reactivated` discriminator
      "command:account.requestAccountDeletion", // §FTA6 / §FTA35 / §M12.1 "the user-facing RequestAccountDeletion command"
      "command:account.suspendAccount", // §M12.3 / Phase-12 "SuspendAccount command"
      "event:account.deletion_cancelled", // W2-OWN-1 (2026-11-11): pending_deletion -> prior standing within the grace window
      "event:account.deletion_requested", // §M40.1 / §FTA35 tombstone + workflow trigger
      "event:account.registered", // §M12.2 lazy-init trigger
      "event:account.restrictions.changed", // W2-OWN-2 (2026-11-11): §M12.1 platform-global restrictions { global_lock, step_up_required }
      "event:account.status.changed", // §M12.1 / §FTA6 backbone standing event
      "query:account.getMaterializationEligibility", // W4-G §M40.1 — ONE minimal fact (may this learner be materialized?), never the standing
      "shared:account.standing", // §FTA6 / §M12.1 AccountStanding representation
    ]);
    // No `account.terminated` / `account.deletion_completed` / `account.deleted` event, no
    // TerminateAccount / CancelAccountDeletion command, no GetAccountStanding query (W4-G's query exposes only the
    // materialization-eligibility fact — never the standing value or its version).
    const names = accountEntries.map((e) => e.name);
    for (const forbidden of [
      "account.terminated",
      "account.deleted",
      "account.deletion_completed",
      "account.suspended",
      "account.reactivated",
      "account.terminateAccount",
      "account.cancelAccountDeletion",
      "account.getAccountStanding",
      "account.setStanding",
      "account.upsertActive",
    ]) {
      expect(names).not.toContain(forbidden);
    }
  });
});

describe("W2-A Account Lifecycle — AccountStanding wire states (contract test #1-3)", () => {
  let standingEnum: string[];
  beforeAll(async () => {
    const reg = await loadRegistry();
    standingEnum = reg.byId.get(id(ACCOUNT_STANDING))!.doc.$defs.AccountStandingState.enum;
  });

  it("the wire states are EXACTLY the four canonical §FTA6 / §M12.1 values, in order", () => {
    expect(standingEnum).toEqual([...CANONICAL_STANDING_STATES]);
  });

  it("does NOT invent an extra state (deleted / disabled / banned / locked / archived / reactivating / deleting)", () => {
    for (const invented of ["deleted", "disabled", "banned", "locked", "archived", "reactivating", "deleting"]) {
      expect(standingEnum).not.toContain(invented);
    }
  });

  it("an unknown standing value fails validation everywhere the enum is used", async () => {
    const { def } = await resolveGraph();
    const standing = def(ACCOUNT_STANDING, "AccountStanding");
    expect(standing({ userId: UUID_A, standing: "active" })).toBe(true);
    expect(standing({ userId: UUID_A, standing: "deleted" })).toBe(false);
    expect(standing({ userId: UUID_A, standing: "ACTIVE" })).toBe(false);
    expect(standing({ userId: UUID_A, standing: "" })).toBe(false);

    const payload = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedPayload");
    expect(payload({ userId: UUID_A, standing: "suspended", change: "suspended" })).toBe(true);
    expect(payload({ userId: UUID_A, standing: "banned", change: "suspended" })).toBe(false);
  });

  it("userId is UUID-shaped per the shared Uuid scalar (contract test #3)", async () => {
    const { def } = await resolveGraph();
    const standing = def(ACCOUNT_STANDING, "AccountStanding");
    expect(standing({ userId: UUID_A, standing: "active" })).toBe(true);
    expect(standing({ userId: "not-a-uuid", standing: "active" })).toBe(false);
    expect(standing({ userId: "12345", standing: "active" })).toBe(false);

    const reg = await loadRegistry();
    const ref = reg.byId.get(id(ACCOUNT_STANDING))!.doc.$defs.AccountStanding.properties.userId.$ref;
    expect(ref).toBe("https://contracts.kpss-os.dev/schema/shared/scalars.v1.json#/$defs/Uuid");
  });
});

describe("W2-A Account Lifecycle — identity ownership + no forbidden fields (contract test #11-13)", () => {
  let rawText: Record<string, string>;
  beforeAll(async () => {
    rawText = {};
    for (const rel of ACCOUNT_MODULES) {
      rawText[rel] = await fs.readFile(path.join(REPO_ROOT, "contracts/schema", rel), "utf8");
    }
  });

  it("no Account Lifecycle contract contains a ke_role / reviewer-role / publisher-role field", async () => {
    const reg = await loadRegistry();
    for (const rel of ACCOUNT_MODULES) {
      const doc = reg.byId.get(id(rel))!.doc;
      const propNames = collectPropertyNames(doc.$defs);
      for (const p of propNames) {
        expect(p.toLowerCase(), `${rel} property ${p}`).not.toMatch(/ke_?role|reviewer|publisher|role$/);
      }
    }
  });

  it("no Account Lifecycle contract contains a credential field (password / secret / token / apiKey / bearer)", () => {
    for (const rel of ACCOUNT_MODULES) {
      // property keys only — descriptions legitimately discuss "no credential" and "no admin-role string".
      const propNames = extractJsonPropertyKeys(rawText[rel]);
      for (const p of propNames) {
        expect(p.toLowerCase(), `${rel} property ${p}`).not.toMatch(
          /password|passwd|secret|credential|apikey|api_key|bearer|access_?token|refresh_?token|service_?role/,
        );
      }
    }
  });

  it("no Account Lifecycle contract couples to auth.users storage or uses email/username as an identity key", async () => {
    const reg = await loadRegistry();
    for (const rel of ACCOUNT_MODULES) {
      const doc = reg.byId.get(id(rel))!.doc;
      const propNames = collectPropertyNames(doc.$defs);
      expect(propNames, `${rel}`).not.toContain("email");
      expect(propNames, `${rel}`).not.toContain("username");
      expect(propNames, `${rel}`).not.toContain("password");
      // structural check: no property schema references an auth.users table/FK/cascade
      // keyword (descriptions that SAY "not a foreign key" are the correct posture and are stripped).
      for (const [name, schema] of Object.entries(collectProperties(doc.$defs))) {
        const s = JSON.stringify(stripDescriptions(schema)).toLowerCase();
        expect(s, `${rel} property ${name}`).not.toMatch(/auth\.users|auth_users|"foreignkey"|"references"|"ondelete"|cascade/);
      }
      // every account IDENTITY field (userId / aggregateId) is the neutral Uuid scalar
      // (itself documented "never a cross-context foreign key"); lineage ids (correlation/causation) use LineageId.
      for (const [name, schema] of Object.entries(collectProperties(doc.$defs))) {
        if (name === "userId" || name === "aggregateId") {
          const ref = (schema as { $ref?: string }).$ref;
          if (ref) {
            expect(ref, `${rel} ${name}`).toBe("https://contracts.kpss-os.dev/schema/shared/scalars.v1.json#/$defs/Uuid");
          }
        }
      }
    }
  });

  it("the canonical identity is the Supabase sub UUID and Supabase Auth stays the identity authority", async () => {
    const reg = await loadRegistry();
    const standingDesc = reg.byId.get(id(ACCOUNT_STANDING))!.doc.description as string;
    expect(standingDesc).toMatch(/Supabase Auth remains the identity/i);
    expect(standingDesc).toMatch(/no identity is migrated/i);
    const userIdDesc = reg.byId.get(id(ACCOUNT_STANDING))!.doc.$defs.AccountStanding.properties.userId.description as string;
    expect(userIdDesc).toMatch(/plain UUID value/i);
    expect(userIdDesc).toMatch(/NOT a foreign key/i);
  });
});

describe("W2-A Account Lifecycle — events reuse the M9.2 enriched EventEnvelope (contract test #7-10)", () => {
  const EVENT_MODULES = [
    { rel: ACCOUNT_REGISTERED, event: "AccountRegisteredEvent", type: "account.registered", envVer: "AccountRegisteredEnvelopeVersion" },
    { rel: ACCOUNT_STATUS_CHANGED, event: "AccountStatusChangedEvent", type: "account.status.changed", envVer: "AccountStatusChangedEnvelopeVersion" },
    { rel: ACCOUNT_DELETION_REQUESTED, event: "AccountDeletionRequestedEvent", type: "account.deletion_requested", envVer: "AccountDeletionRequestedEnvelopeVersion" },
  ] as const;

  it("every account.* event composes over the CANONICAL EventEnvelope — no second envelope is introduced", async () => {
    const reg = await loadRegistry();
    for (const { rel, event } of EVENT_MODULES) {
      const def = reg.byId.get(id(rel))!.doc.$defs[event];
      const base = def.allOf?.[0]?.$ref;
      expect(base, `${rel}`).toBe("https://contracts.kpss-os.dev/schema/shared/event-envelope.v1.json#/$defs/EventEnvelope");
      // the account contract must NOT define its own *Envelope def
      const defNames = Object.keys(reg.byId.get(id(rel))!.doc.$defs);
      expect(defNames.filter((n) => /Envelope$/.test(n) && n !== `${event.replace(/Event$/, "")}EnvelopeVersion`)).toEqual([]);
    }
  });

  it("every account.* event is the STRICT enriched new-producer shape (correlationId LineageId, causation key, aggregate identity)", async () => {
    const { def } = await resolveGraph();
    for (const { rel, event, type } of EVENT_MODULES) {
      const v = def(rel, event);
      const payload = type === "account.status.changed"
        ? { userId: UUID_A, standing: "suspended", change: "suspended" }
        : { userId: UUID_A };
      expect(v(enrichedEvent(type, payload)), `${rel} accepts a well-formed enriched event`).toBe(true);
      expect(v(enrichedEvent(type, payload, { correlationId: undefined }))).toBe(false); // required
      expect(v(enrichedEvent(type, payload, { correlationId: "has spaces" }))).toBe(false); // strict LineageId
      expect(v(enrichedEvent(type, payload, { causationId: undefined }))).toBe(false); // required key
      expect(v(enrichedEvent(type, payload, { causationId: "caused_by-2" }))).toBe(true); // explicit non-null ok
      expect(v(enrichedEvent(type, payload, { aggregateType: undefined }))).toBe(false);
      expect(v(enrichedEvent(type, payload, { aggregateId: undefined }))).toBe(false);
      expect(v(enrichedEvent(type, payload, { traceparent: GOOD_TRACEPARENT }))).toBe(true);
      // a bare legacy 7-field envelope is NOT a valid account event (strict enriched)
      expect(v({ eventId: UUID_A, type, version: "1.0.0", occurredAt: "2026-09-09T12:00:00.000Z", traceId: "t", producer: "p", payload })).toBe(false);
    }
  });

  it("the concrete event contract major is mechanically pinned to x-contract.version (contract test #8)", async () => {
    const reg = await loadRegistry();
    for (const { rel, event, envVer } of EVENT_MODULES) {
      const mod = reg.byId.get(id(rel))!;
      expect(mod.xContract.version).toBe(1);
      expect(mod.xContract.envelopeMajor).toBe(1);
      expect(mod.doc.$defs[envVer].pattern).toBe(`^${mod.xContract.version}\\.\\d+\\.\\d+$`);
      expect(mod.xContract.eventType).toBe(reg.byId.get(id(rel))!.doc.$defs[`${event.replace(/Event$/, "")}EventType`].const);
    }
  });

  it("each account.* event accepts a 1.x envelope version and rejects 2.x / malformed", async () => {
    const { def } = await resolveGraph();
    for (const { rel, event, type } of EVENT_MODULES) {
      const v = def(rel, event);
      const payload = type === "account.status.changed"
        ? { userId: UUID_A, standing: "suspended", change: "suspended" }
        : { userId: UUID_A };
      for (const ok of ["1.0.0", "1.7.3", "1.999.0"]) expect(v(enrichedEvent(type, payload, { version: ok })), ok).toBe(true);
      for (const bad of ["2.0.0", "0.1.0", "1.0", "v1.0.0"]) expect(v(enrichedEvent(type, payload, { version: bad })), bad).toBe(false);
    }
  });

  it("required envelope + payload fields cannot disappear (contract test #9 — incl. aggregateVersion)", async () => {
    const { def } = await resolveGraph();
    const v = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedEvent");
    const base = enrichedEvent("account.status.changed", { userId: UUID_A, standing: "suspended", change: "suspended" });
    for (const key of ["eventId", "type", "version", "occurredAt", "producer", "payload", "correlationId", "causationId", "aggregateType", "aggregateId", "aggregateVersion"]) {
      const c: Record<string, unknown> = { ...base };
      delete c[key];
      expect(v(c), `missing ${key} must fail`).toBe(false);
    }
    const payloadDef = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedPayload");
    for (const key of ["userId", "standing", "change"]) {
      const p: Record<string, unknown> = { userId: UUID_A, standing: "suspended", change: "suspended" };
      delete p[key];
      expect(payloadDef(p), `payload missing ${key} must fail`).toBe(false);
    }
  });

  it("an unknown discriminant literal is rejected (contract test #10 — value strictness)", async () => {
    const { def } = await resolveGraph();
    for (const { rel, event, type } of EVENT_MODULES) {
      const v = def(rel, event);
      const payload = type === "account.status.changed"
        ? { userId: UUID_A, standing: "suspended", change: "suspended" }
        : { userId: UUID_A };
      expect(v(enrichedEvent("account.some.other", payload))).toBe(false);
      expect(v(enrichedEvent(type.toUpperCase(), payload))).toBe(false);
    }
  });
});

describe("W2-A Account Lifecycle — account.status.changed REQUIRES the status-version ordering primitive (§C9 / §C10 / §FTA41)", () => {
  const statusPayload = { userId: UUID_A, standing: "suspended", change: "suspended" } as const;

  it("RESOLVED SCHEMA: an otherwise-valid account.status.changed with NO aggregateVersion FAILS validation", async () => {
    const { def } = await resolveGraph();
    const v = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedEvent");
    // every other required field present, aggregateVersion absent -> FAIL
    const noVersion = enrichedEvent("account.status.changed", statusPayload, { aggregateVersion: undefined });
    expect("aggregateVersion" in noVersion ? noVersion.aggregateVersion : "ABSENT").toBe(undefined);
    expect(v(noVersion), JSON.stringify(v.errors)).toBe(false);
    // explicitly delete the key too (belt and braces)
    const stripped: Record<string, unknown> = { ...enrichedEvent("account.status.changed", statusPayload) };
    delete stripped.aggregateVersion;
    expect(v(stripped)).toBe(false);
  });

  it("RESOLVED SCHEMA: the SAME event WITH a valid aggregateVersion PASSES", async () => {
    const { def } = await resolveGraph();
    const v = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedEvent");
    for (const ok of [0, 1, 7, 42, 999999]) {
      expect(v(enrichedEvent("account.status.changed", statusPayload, { aggregateVersion: ok })), `aggregateVersion=${ok}`).toBe(true);
    }
  });

  it("RESOLVED SCHEMA: an invalid aggregateVersion (per the inherited EventEnvelope rules) FAILS", async () => {
    const { def } = await resolveGraph();
    const v = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedEvent");
    for (const bad of [-1, 1.5, "7", null, true, {}, [], "1e3"]) {
      expect(v(enrichedEvent("account.status.changed", statusPayload, { aggregateVersion: bad })), `aggregateVersion=${JSON.stringify(bad)}`).toBe(false);
    }
  });

  it("the concrete contract lists aggregateVersion as REQUIRED and inherits the canonical envelope constraints (integer, minimum 0)", async () => {
    const reg = await loadRegistry();
    const def = reg.byId.get(id(ACCOUNT_STATUS_CHANGED))!.doc.$defs.AccountStatusChangedEvent;
    const branch = def.allOf[1];
    expect(branch.required).toContain("aggregateVersion");
    // it is the EXISTING envelope ordering primitive, restated with the canonical constraints — not a new scalar.
    expect(branch.properties.aggregateVersion.type).toBe("integer");
    expect(branch.properties.aggregateVersion.minimum).toBe(0);
    expect(Object.keys(branch.properties)).not.toContain("statusVersion");
    // the base EventEnvelope keeps aggregateVersion optional (this contract narrows it)
    const envelope = reg.byId.get("https://contracts.kpss-os.dev/schema/shared/event-envelope.v1.json")!.doc;
    expect(envelope.$defs.EventEnvelope.required).not.toContain("aggregateVersion");
    expect(envelope.$defs.EventEnvelope.properties.aggregateVersion.type).toBe("integer");
    expect(envelope.$defs.EventEnvelope.properties.aggregateVersion.minimum).toBe(0);
  });

  it("the contract DOCUMENTS the monotonic per-account standing/status sequence semantics (ordering / idempotency / stale-event rejection) — no storage detail", async () => {
    const reg = await loadRegistry();
    const mod = reg.byId.get(id(ACCOUNT_STATUS_CHANGED))!;
    const eventDesc = mod.doc.$defs.AccountStatusChangedEvent.description as string;
    const fieldDesc = mod.doc.$defs.AccountStatusChangedEvent.allOf[1].properties.aggregateVersion.description as string;
    // R2 — the field description carries the full canonical semantics
    expect(fieldDesc).toMatch(/monotonic per-account/i);
    expect(fieldDesc).toMatch(/AccountStanding \/ account-status sequence/i);
    expect(fieldDesc).toMatch(/ordering/i);
    expect(fieldDesc).toMatch(/idempotenc/i);
    expect(fieldDesc).toMatch(/stale-event rejection/i);
    // the event-type description states the ordered-stream + projection-use rationale
    expect(eventDesc).toMatch(/genuinely ordered per-account stream/i);
    expect(eventDesc).toMatch(/idempotenc/i);
    expect(eventDesc).toMatch(/stale-event rejection/i);
    // no DB column / storage / counter implementation is defined (§R2 — wire semantics only)
    for (const text of [eventDesc, fieldDesc]) {
      expect(text).not.toMatch(/\bcolumn\b|\btable\b|\bsequence generator\b|nextval|serial\b|bigserial|counter table/i);
    }
  });

  it("NO deferred-sequencing / optional claim remains for account.status.changed (only the business counter is deferred)", async () => {
    const reg = await loadRegistry();
    const mod = reg.byId.get(id(ACCOUNT_STATUS_CHANGED))!;
    const blob = JSON.stringify({
      top: mod.doc.description,
      xc: mod.xContract,
      event: mod.doc.$defs.AccountStatusChangedEvent.description,
      field: mod.doc.$defs.AccountStatusChangedEvent.allOf[1].properties.aggregateVersion.description,
    });
    expect(blob).not.toMatch(/stays optional|is optional|optional here|sequencing is deferred|producer emission rule is a later-stage decision/i);
    // it is explicit that the field requirement is NOT deferred
    expect(blob).toMatch(/requirement.*not deferred|not deferred.*requirement|the contract already requires the field|REQUIRE/i);
    // README reflects it too
    const readme = await fs.readFile(path.join(REPO_ROOT, "contracts/README.md"), "utf8");
    expect(readme).toMatch(/requires.*aggregateVersion|aggregateVersion.*ordering primitive/i);
  });

  it("GENERATED TS: AccountStatusChangedEvent.aggregateVersion is REQUIRED (not optional)", async () => {
    const ts = await fs.readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    const block = ts.match(/export type AccountStatusChangedEvent = EventEnvelope & \{[\s\S]*?\n\};/)![0];
    expect(block).toMatch(/\n {2}aggregateVersion: number;/);
    expect(block).not.toMatch(/aggregateVersion\?: number/);
  });

  it("GENERATED Java: AccountStatusChangedEvent exposes aggregateVersion as a non-optional primitive (generator convention)", async () => {
    const java = await fs.readFile(
      path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated/AccountStatusChangedEvent.java"),
      "utf8",
    );
    expect(java).toMatch(/private long aggregateVersion;/);
    expect(java).not.toMatch(/private Long aggregateVersion;/);
    expect(java).toMatch(/public long getAggregateVersion\(\)/);
    expect(java).toMatch(/^\s*\/\/ required — REQUIRED for account\.status\.changed/m);
  });

  it("GENERATED Kotlin + Go: aggregateVersion is required (no `?`, no `= null`, no omitempty)", async () => {
    const kt = await fs.readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    const ktBlock = kt.match(/data class AccountStatusChangedEvent\([\s\S]*?\n\)/)![0];
    expect(ktBlock).toMatch(/val aggregateVersion: Long, \/\/ required/);
    expect(ktBlock).not.toMatch(/val aggregateVersion: Long\?/);

    const go = await fs.readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    const goBlock = go.match(/type AccountStatusChangedEvent struct \{[\s\S]*?\n\}/)![0];
    expect(goBlock).toMatch(/AggregateVersion\s+int64\s+`json:"aggregateVersion"`\s+\/\/ required/);
    expect(goBlock).not.toMatch(/AggregateVersion\s+\*int64/);
    expect(goBlock).not.toMatch(/aggregateVersion,omitempty/);
  });

  it("R4 — account.registered and account.deletion_requested keep aggregateVersion OPTIONAL (status sequence is required only for status.changed)", async () => {
    const reg = await loadRegistry();
    const { def } = await resolveGraph();
    for (const rel of [ACCOUNT_REGISTERED, ACCOUNT_DELETION_REQUESTED]) {
      const eventName = rel === ACCOUNT_REGISTERED ? "AccountRegisteredEvent" : "AccountDeletionRequestedEvent";
      const branch = reg.byId.get(id(rel))!.doc.$defs[eventName].allOf[1];
      expect(branch.required, `${rel}`).not.toContain("aggregateVersion");
      // the resolved schema accepts these events WITHOUT aggregateVersion
      const v = def(rel, eventName);
      expect(v(enrichedEvent(eventName === "AccountRegisteredEvent" ? "account.registered" : "account.deletion_requested", { userId: UUID_A }))).toBe(true);
    }
    const ts = await fs.readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    for (const t of ["AccountRegisteredEvent", "AccountDeletionRequestedEvent"]) {
      const block = ts.match(new RegExp(`export type ${t} = EventEnvelope & \\{[\\s\\S]*?\\n\\};`))![0];
      expect(block, t).not.toMatch(/aggregateVersion: number;/);
    }
  });

  it("R5 — the status-version fix encodes NO transition-matrix rule (change and standing stay independent)", async () => {
    const { def } = await resolveGraph();
    const v = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedEvent");
    // a semantically 'mismatched' change/standing pair is still structurally valid — the contract does not lock the matrix
    expect(v(enrichedEvent("account.status.changed", { userId: UUID_A, standing: "active", change: "suspended" }, { aggregateVersion: 3 }))).toBe(true);
    expect(v(enrichedEvent("account.status.changed", { userId: UUID_A, standing: "terminated", change: "reactivated" }, { aggregateVersion: 4 }))).toBe(true);
    // structurally: the payload declares no JSON Schema applicator/conditional keyword
    const reg = await loadRegistry();
    const payloadDef = reg.byId.get(id(ACCOUNT_STATUS_CHANGED))!.doc.$defs.AccountStatusChangedPayload;
    for (const kw of allSchemaKeywords(payloadDef)) {
      expect(["if", "then", "else", "oneOf", "anyOf", "allOf", "not", "dependentSchemas", "dependentRequired"], `payload declares ${kw}`).not.toContain(kw);
    }
    // and the whole account-status-changed contract adds no cross-field constraint on standing/change
    const doc = reg.byId.get(id(ACCOUNT_STATUS_CHANGED))!.doc;
    expect(allSchemaKeywords(doc.$defs.AccountStatusChangedPayload)).not.toContain("dependentRequired");
    expect(JSON.stringify(doc.$defs.AccountStatusChange.enum)).toBe(JSON.stringify([...FTA6_STATUS_CHANGE_DISCRIMINATOR]));
  });
});

describe("W2-A Account Lifecycle — account.status.changed carries only canonical standing semantics (contract test #14)", () => {
  it("the payload is exactly { userId, standing, change } — no profile data, no KE role, no email, no credentials", async () => {
    const reg = await loadRegistry();
    const payload = reg.byId.get(id(ACCOUNT_STATUS_CHANGED))!.doc.$defs.AccountStatusChangedPayload;
    expect(Object.keys(payload.properties).sort()).toEqual(["change", "standing", "userId"]);
    expect(payload.required.slice().sort()).toEqual(["change", "standing", "userId"]);
  });

  it("`change` is EXACTLY the §FTA6 discriminator set — suspended / reactivated / deletion_requested / terminated", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.get(id(ACCOUNT_STATUS_CHANGED))!.doc.$defs.AccountStatusChange.enum).toEqual([
      ...FTA6_STATUS_CHANGE_DISCRIMINATOR,
    ]);
  });

  it("the payload is sufficient for a security projection WITHOUT a synchronous Account Lifecycle lookup (§FTA6)", async () => {
    const { def } = await resolveGraph();
    const p = def(ACCOUNT_STATUS_CHANGED, "AccountStatusChangedPayload");
    // the new standing + who — enough to update a local projection
    expect(p({ userId: UUID_A, standing: "suspended", change: "suspended" })).toBe(true);
    expect(p({ userId: UUID_A, standing: "active", change: "reactivated" })).toBe(true);
    expect(p({ userId: UUID_A, standing: "pending_deletion", change: "deletion_requested" })).toBe(true);
    expect(p({ userId: UUID_A, standing: "terminated", change: "terminated" })).toBe(true);
  });
});

describe("W2-A Account Lifecycle — account.deletion_requested is a request, not a completion (contract test #15)", () => {
  it("its eventType is literally account.deletion_requested — never a completion name", async () => {
    const reg = await loadRegistry();
    const mod = reg.byId.get(id(ACCOUNT_DELETION_REQUESTED))!;
    expect(mod.xContract.eventType).toBe("account.deletion_requested");
    expect(mod.doc.$defs.AccountDeletionRequestedEventType.const).toBe("account.deletion_requested");
    for (const completion of ["account.deleted", "account.deletion_completed", "account.terminated", "account.purged"]) {
      expect(mod.xContract.eventType).not.toBe(completion);
    }
  });

  it("its payload models NO completed-deletion effect (no deletedAt / purgedAt / identityDeleted / terminated / completed field)", async () => {
    const reg = await loadRegistry();
    const payload = reg.byId.get(id(ACCOUNT_DELETION_REQUESTED))!.doc.$defs.AccountDeletionRequestedPayload;
    expect(Object.keys(payload.properties)).toEqual(["userId"]);
    for (const forbidden of [
      "deletedAt",
      "purgedAt",
      "identityDeleted",
      "authIdentityDeleted",
      "terminated",
      "completed",
      "workflowCompleted",
      "dataErased",
    ]) {
      expect(Object.keys(payload.properties)).not.toContain(forbidden);
    }
  });

  it("the contract description states it is the accepted REQUEST / tombstone, not a finished deletion (§M40.1 / §FTA35)", async () => {
    const reg = await loadRegistry();
    const desc = reg.byId.get(id(ACCOUNT_DELETION_REQUESTED))!.doc.description as string;
    expect(desc).toMatch(/accepted deletion REQUEST/i);
    expect(desc).toMatch(/NOT a completed deletion/i);
    expect(desc).toMatch(/tombstone/i);
    expect(desc).toMatch(/never resurrect/i);
    // it does not model workflow completion / auth identity deletion as done
    expect(desc).toMatch(/does NOT imply/i);
  });

  it("account.registered propagates identity registration but does NOT transfer identity ownership (§M12.2 / §FTA6)", async () => {
    const reg = await loadRegistry();
    const desc = reg.byId.get(id(ACCOUNT_REGISTERED))!.doc.description as string;
    expect(desc).toMatch(/does NOT transfer identity ownership/i);
    expect(desc).toMatch(/deletion-tombstone check/i); // anti-resurrection preserved at contract level
    const payload = reg.byId.get(id(ACCOUNT_REGISTERED))!.doc.$defs.AccountRegisteredPayload;
    expect(Object.keys(payload.properties)).toEqual(["userId"]);
  });
});

describe("W2-A Account Lifecycle — command contracts (self-service vs administrative)", () => {
  it("RequestAccountDeletion is self-service: it has NO request body / no client-supplied target user", async () => {
    const reg = await loadRegistry();
    const mod = reg.byId.get(id(CMD_REQUEST_DELETION))!;
    expect(Object.keys(mod.doc.$defs).sort()).toEqual(["RequestAccountDeletionResponse"]);
    expect(mod.doc.$defs.RequestAccountDeletionRequest).toBeUndefined();
    expect(mod.xContract.name).toBe("account.requestAccountDeletion");
    expect(mod.doc.description).toMatch(/NO request body/i);
    expect(mod.doc.description).toMatch(/subject is always the authenticated principal/i);
  });

  it("SuspendAccount / ReactivateAccount are administrative: request carries ONLY the target userId", async () => {
    const reg = await loadRegistry();
    for (const rel of [CMD_SUSPEND, CMD_REACTIVATE]) {
      const mod = reg.byId.get(id(rel))!;
      const reqName = rel === CMD_SUSPEND ? "SuspendAccountRequest" : "ReactivateAccountRequest";
      const req = mod.doc.$defs[reqName];
      expect(Object.keys(req.properties)).toEqual(["userId"]);
      expect(req.required).toEqual(["userId"]);
      expect(req.properties.userId.$ref).toBe(
        "https://contracts.kpss-os.dev/schema/shared/scalars.v1.json#/$defs/Uuid",
      );
      // structural: the request $def declares no role / capability / scope property key
      const keys = Object.keys(collectProperties({ x: req }));
      for (const k of keys) expect(k.toLowerCase()).not.toMatch(/role|capability|scope|admin|credential/);
      // and the contract documents that authorization is a scoped staff capability verified by the context
      expect(mod.doc.description).toMatch(/scoped staff capability/i);
    }
  });

  it("no command claims retry / idempotency safety (it is owned by the Stage-2+ domain implementation)", async () => {
    const reg = await loadRegistry();
    for (const rel of [CMD_REQUEST_DELETION, CMD_SUSPEND, CMD_REACTIVATE]) {
      const xc = reg.byId.get(id(rel))!.xContract;
      expect(xc.retrySafety).toMatch(/NOT GUARANTEED/);
      expect(xc.transport).toMatch(/NOT BOUND/);
    }
  });
});

describe("W2-OWN-1 / W2-OWN-2 — the deletion-cancellation and restriction events (decided 2026-11-11 by delegated owner authority)", () => {
  const MODULES = [
    {
      rel: ACCOUNT_DELETION_CANCELLED,
      event: "AccountDeletionCancelledEvent",
      type: "account.deletion_cancelled",
      payload: { userId: UUID_A, restoredStanding: "suspended" },
    },
    {
      rel: ACCOUNT_RESTRICTIONS_CHANGED,
      event: "AccountRestrictionsChangedEvent",
      type: "account.restrictions.changed",
      payload: { userId: UUID_A, restriction: "global_lock", change: "set", restrictions: ["global_lock"] },
    },
  ] as const;

  it("both compose over the CANONICAL EventEnvelope and are pinned to envelope major 1", async () => {
    const reg = await loadRegistry();
    for (const { rel, event } of MODULES) {
      const mod = reg.byId.get(id(rel))!;
      expect(mod.doc.$defs[event].allOf[0].$ref, rel).toBe("https://contracts.kpss-os.dev/schema/shared/event-envelope.v1.json#/$defs/EventEnvelope");
      expect(mod.xContract.version).toBe(1);
      expect(mod.xContract.envelopeMajor).toBe(1);
      expect(mod.xContract.producer).toBe("kpss-account-lifecycle");
      expect(mod.xContract.aggregateType).toBe("account");
      expect(mod.doc.$defs[`${event.replace(/Event$/, "")}EnvelopeVersion`].pattern).toBe(`^${mod.xContract.version}\\.\\d+\\.\\d+$`);
    }
  });

  it("both are the STRICT enriched shape AND require aggregateVersion (one per-account status sequence)", async () => {
    const { def } = await resolveGraph();
    for (const { rel, event, type, payload } of MODULES) {
      const v = def(rel, event);
      const ok = enrichedEvent(type, payload, { aggregateVersion: 9 });
      expect(v(ok), `${rel} accepts a well-formed event`).toBe(true);
      for (const key of ["correlationId", "causationId", "aggregateType", "aggregateId", "aggregateVersion", "payload"]) {
        const c: Record<string, unknown> = { ...ok };
        delete c[key];
        expect(v(c), `${rel} missing ${key}`).toBe(false);
      }
      expect(v({ ...ok, aggregateVersion: -1 })).toBe(false);
      expect(v({ ...ok, version: "2.0.0" })).toBe(false);
      expect(v({ ...ok, type: "account.status.changed" })).toBe(false);
    }
  });

  it("the restriction vocabulary is EXACTLY { global_lock, step_up_required } and the change is EXACTLY { set, cleared }", async () => {
    const reg = await loadRegistry();
    const defs = reg.byId.get(id(ACCOUNT_RESTRICTIONS_CHANGED))!.doc.$defs;
    expect(defs.AccountRestriction.enum).toEqual([...W2_OWN_RESTRICTIONS]);
    expect(defs.AccountRestrictionChange.enum).toEqual(["set", "cleared"]);
    const { def } = await resolveGraph();
    const p = def(ACCOUNT_RESTRICTIONS_CHANGED, "AccountRestrictionsChangedPayload");
    expect(p({ userId: UUID_A, restriction: "step_up_required", change: "cleared", restrictions: [] })).toBe(true);
    expect(p({ userId: UUID_A, restriction: "banned", change: "set", restrictions: ["banned"] })).toBe(false);
    expect(p({ userId: UUID_A, restriction: "global_lock", change: "added", restrictions: ["global_lock"] })).toBe(false);
    expect(p({ userId: UUID_A, restriction: "global_lock", change: "set", restrictions: ["global_lock", "global_lock"] })).toBe(false);
    expect(p({ userId: UUID_A, restriction: "global_lock", change: "set" })).toBe(false);
  });

  it("the payloads carry only canonical semantics — no actor, reason, credential, profile or KE-role field", async () => {
    const reg = await loadRegistry();
    expect(Object.keys(reg.byId.get(id(ACCOUNT_DELETION_CANCELLED))!.doc.$defs.AccountDeletionCancelledPayload.properties).sort()).toEqual([
      "restoredStanding",
      "userId",
    ]);
    expect(Object.keys(reg.byId.get(id(ACCOUNT_RESTRICTIONS_CHANGED))!.doc.$defs.AccountRestrictionsChangedPayload.properties).sort()).toEqual([
      "change",
      "restriction",
      "restrictions",
      "userId",
    ]);
  });

  it("the restored standing reuses the ONE shared standing enum (no second vocabulary)", async () => {
    const reg = await loadRegistry();
    const prop = reg.byId.get(id(ACCOUNT_DELETION_CANCELLED))!.doc.$defs.AccountDeletionCancelledPayload.properties.restoredStanding;
    expect(prop.$ref).toBe("https://contracts.kpss-os.dev/schema/shared/account-standing.v1.json#/$defs/AccountStandingState");
  });

  it("the v1 standing / status-change vocabularies are UNCHANGED by the owner decisions", async () => {
    const reg = await loadRegistry();
    expect(reg.byId.get(id(ACCOUNT_STANDING))!.doc.$defs.AccountStandingState.enum).toEqual([...CANONICAL_STANDING_STATES]);
    expect(reg.byId.get(id(ACCOUNT_STATUS_CHANGED))!.doc.$defs.AccountStatusChange.enum).toEqual([...FTA6_STATUS_CHANGE_DISCRIMINATOR]);
  });
});

describe("W2-A Account Lifecycle — generated targets are current (contract test #4-6, #16)", () => {
  it("the account contracts appear in every generated runtime target", async () => {
    const ts = await fs.readFile(path.join(REPO_ROOT, "packages/contracts/src/generated/contracts.ts"), "utf8");
    expect(ts).toMatch(/export type AccountStandingState = 'active' \| 'suspended' \| 'pending_deletion' \| 'terminated';/);
    expect(ts).toMatch(/export type AccountStatusChange = 'suspended' \| 'reactivated' \| 'deletion_requested' \| 'terminated';/);
    expect(ts).toMatch(/export type AccountDeletionRequestedEventType = 'account\.deletion_requested';/);

    const kotlin = await fs.readFile(path.join(REPO_ROOT, "contracts/generated/kotlin/Contracts.kt"), "utf8");
    expect(kotlin).toContain('PendingDeletion("pending_deletion")');
    expect(kotlin).toContain('AccountDeletionRequested("account.deletion_requested")');

    const go = await fs.readFile(path.join(REPO_ROOT, "contracts/generated/go/contracts.go"), "utf8");
    expect(go).toContain('AccountStandingStatePendingDeletion AccountStandingState = "pending_deletion"');
    expect(go).toContain('AccountStatusChangeDeletionRequested AccountStatusChange = "deletion_requested"');
  });

  it("one public Java type per file for every account contract type (valid javac layout)", async () => {
    const jdir = path.join(REPO_ROOT, "contracts/generated/java/dev/kpssos/contracts/generated");
    const expected = [
      "AccountStanding",
      "AccountStandingState",
      "AccountRegisteredEvent",
      "AccountRegisteredEventType",
      "AccountRegisteredPayload",
      "AccountStatusChangedEvent",
      "AccountStatusChangedEventType",
      "AccountStatusChangedPayload",
      "AccountStatusChange",
      "AccountDeletionRequestedEvent",
      "AccountDeletionRequestedEventType",
      "AccountDeletionRequestedPayload",
      "AccountDeletionCancelledEvent",
      "AccountDeletionCancelledEventType",
      "AccountDeletionCancelledPayload",
      "AccountRestrictionsChangedEvent",
      "AccountRestrictionsChangedEventType",
      "AccountRestrictionsChangedPayload",
      "AccountRestriction",
      "AccountRestrictionChange",
      "RequestAccountDeletionResponse",
      "SuspendAccountRequest",
      "SuspendAccountResponse",
      "ReactivateAccountRequest",
      "ReactivateAccountResponse",
    ];
    for (const name of expected) {
      const src = await fs.readFile(path.join(jdir, `${name}.java`), "utf8");
      expect((src.match(/^package /gm) ?? []).length, name).toBe(1);
      expect((src.match(/^public (final class|enum|class|interface) (\w+)/gm) ?? []).length, name).toBe(1);
      expect(src, name).toContain(`dev.kpssos.contracts.generated`);
    }
  });

  it("the IR classifies AccountStandingState wire literals exactly (Java/Kotlin/Go parity)", async () => {
    const ir = buildIR(await bundleSchema());
    const t = ir.types.find((x: { name: string }) => x.name === "AccountStandingState") as { members: { wire: string; constName: string }[] };
    expect(t.members.map((m) => m.wire)).toEqual([...CANONICAL_STANDING_STATES]);
    for (const m of t.members) expect(m.constName).toMatch(/^[A-Z][A-Za-z0-9]*$/);
    const change = ir.types.find((x: { name: string }) => x.name === "AccountStatusChange") as { members: { wire: string }[] };
    expect(change.members.map((m) => m.wire)).toEqual([...FTA6_STATUS_CHANGE_DISCRIMINATOR]);
  });

  it("contracts:check detects drift in an account schema (contract test #16)", async () => {
    // an unregenerated change to an account schema -> STALE against the committed tree.
    const os = await import("node:os");
    const schemaRoot = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "kpss-acct-")), "schema");
    try {
      await fs.cp(path.join(REPO_ROOT, "contracts/schema"), schemaRoot, { recursive: true });
      const schemaFile = path.join(schemaRoot, ACCOUNT_STANDING);
      const doc = JSON.parse(await fs.readFile(schemaFile, "utf8"));
      doc.$defs.AccountStanding.properties.extraNote = { type: "string", description: "drift probe" };
      await fs.writeFile(schemaFile, JSON.stringify(doc, null, 2));
      const mutatedExpected = await generateRelative(schemaRoot);
      expect(mutatedExpected.get("contracts/generated/kotlin/Contracts.kt")).toContain("extraNote");
      const problems = (await auditGenerated(mutatedExpected, REPO_ROOT)).join("\n");
      expect(problems).toMatch(/STALE\s+packages\/contracts\/src\/generated\/contracts\.ts/);
      expect(problems).toMatch(/STALE\s+contracts\/generated\/kotlin\/Contracts\.kt/);
    } finally {
      await fs.rm(path.dirname(schemaRoot), { recursive: true, force: true });
    }
  });
});

describe("W2 BOUNDARY — the contract is the authority; the Spring implementation consumes it read-only", () => {
  const SPRING = "services/spring-platform";

  it("W2-B: the executable Account Lifecycle context exists in its own module + package (not the foundation, one Spring Boot app)", async () => {
    const moduleDir = path.join(REPO_ROOT, SPRING, "platform-account/src/main/java/dev/kpssos/platform/account");
    const moduleFile = await fs.readFile(path.join(moduleDir, "AccountLifecycleModule.java"), "utf8");
    expect(moduleFile).toMatch(/@Configuration/);
    expect(moduleFile).toMatch(/@ConditionalOnProperty/); // gated like the foundation backbone
    const app = await fs.readFile(
      path.join(REPO_ROOT, SPRING, "platform-app/src/main/java/dev/kpssos/platform/app/PlatformApplication.java"),
      "utf8",
    );
    // The W2-B intent: the ONE Spring Boot app wires the Foundation AND the Account Lifecycle context (not the foundation
    // alone). Later waves legitimately import MORE modules (W3-B / W3-C / W3-D), so this checks required MEMBERSHIP of the
    // @Import list — never an exact list, and never a bare mention of a name elsewhere in the file (its `import`
    // statements and Javadoc name the modules too).
    expect(missingRequiredModules(app), "PlatformApplication must @Import FoundationModule and AccountLifecycleModule").toEqual([]);
    // still exactly one @SpringBootApplication (checked by the ArchUnit rule too)
    const parentPom = await fs.readFile(path.join(REPO_ROOT, SPRING, "pom.xml"), "utf8");
    expect(parentPom).toMatch(/<module>platform-account<\/module>/);
    // the foundation must not have accreted the business context
    for await (const f of walk(path.join(REPO_ROOT, SPRING, "platform-foundation/src/main"))) {
      if (f.endsWith(".java")) {
        const src = await fs.readFile(f, "utf8");
        expect(src, `${path.basename(f)} must not declare a platform.account package`).not.toMatch(
          /^package\s+dev\.kpssos\.platform\.account/m,
        );
      }
    }
  });

  describe("W2-B @Import membership helper — REQUIRED membership, not an exact list (synthetic, in-memory sources)", () => {
    /** A synthetic PlatformApplication. Its `import` statements AND Javadoc name BOTH modules, whatever the @Import says. */
    const javaApp = (importAnnotation: string): string =>
      [
        "package dev.kpssos.platform.app;",
        "import dev.kpssos.platform.account.AccountLifecycleModule;",
        "import dev.kpssos.platform.foundation.FoundationModule;",
        "/** It imports {@link FoundationModule} and {@link AccountLifecycleModule}. */",
        "@SpringBootApplication",
        importAnnotation,
        "public class PlatformApplication {}",
      ].join("\n");

    it("REQUIRE_FOUNDATION_MODULE: dropping FoundationModule fails even though its import statement and Javadoc still name it", () => {
      expect(missingRequiredModules(javaApp("@Import({AccountLifecycleModule.class})"))).toEqual(["FoundationModule"]);
      expect(missingRequiredModules(javaApp("@Import({AccountLifecycleModule.class, CurriculumRegistryModule.class})"))).toEqual(["FoundationModule"]);
    });

    it("REQUIRE_ACCOUNT_LIFECYCLE_MODULE: dropping AccountLifecycleModule fails even though its import statement and Javadoc still name it", () => {
      expect(missingRequiredModules(javaApp("@Import({FoundationModule.class})"))).toEqual(["AccountLifecycleModule"]);
      expect(missingRequiredModules(javaApp("@Import({FoundationModule.class, PreparationModule.class})"))).toEqual(["AccountLifecycleModule"]);
    });

    it("both modules missing are both reported, and a file with no @Import at all fails on both", () => {
      expect(missingRequiredModules(javaApp("@Import({ExamCatalogModule.class})"))).toEqual(["FoundationModule", "AccountLifecycleModule"]);
      expect(missingRequiredModules(javaApp(""))).toEqual(["FoundationModule", "AccountLifecycleModule"]);
    });

    it("ALLOW_ADDITIONAL_LEGITIMATE_MODULES: extra modules never fail it — any order, any formatting", () => {
      const accepted = [
        "@Import({FoundationModule.class, AccountLifecycleModule.class})", // the historical W2-B shape
        "@Import({FoundationModule.class, AccountLifecycleModule.class, CurriculumRegistryModule.class})",
        "@Import({AccountLifecycleModule.class, SomethingElseModule.class, FoundationModule.class})", // reordered
        "@Import({\n  FoundationModule.class,\n  AccountLifecycleModule.class,\n  CurriculumRegistryModule.class,\n  ExamCatalogModule.class,\n  PreparationModule.class\n})", // the real multi-line shape
        "@Import({\n  FoundationModule.class,\n  AccountLifecycleModule.class,\n})", // trailing comma
        "@Import(value = {FoundationModule.class, AccountLifecycleModule.class, FutureWaveModule.class})",
        "@Import({dev.kpssos.platform.foundation.FoundationModule.class, dev.kpssos.platform.account.AccountLifecycleModule.class})", // fully qualified
      ];
      for (const annotation of accepted) expect(missingRequiredModules(javaApp(annotation)), annotation).toEqual([]);
    });

    it("no false positive: a module that is only commented out inside the list, or only named in a comment, does NOT count", () => {
      expect(missingRequiredModules(javaApp("@Import({FoundationModule.class, /* AccountLifecycleModule.class, */ CurriculumRegistryModule.class})"))).toEqual(["AccountLifecycleModule"]);
      expect(missingRequiredModules(javaApp("@Import({FoundationModule.class,\n  // AccountLifecycleModule.class,\n  CurriculumRegistryModule.class})"))).toEqual(["AccountLifecycleModule"]);
      // an @Import that only appears INSIDE a comment is not an annotation
      expect(missingRequiredModules(["/* @Import({FoundationModule.class, AccountLifecycleModule.class}) */", "public class PlatformApplication {}"].join("\n"))).toEqual([
        "FoundationModule",
        "AccountLifecycleModule",
      ]);
    });
  });

  it("the Spring context consumes the generated neutral contract enum — it defines no second standing vocabulary", async () => {
    const accountDir = path.join(REPO_ROOT, SPRING, "platform-account/src/main/java/dev/kpssos/platform/account");
    let importsGeneratedEnum = false;
    let definesOwnEnum = false;
    for await (const f of walk(accountDir)) {
      if (!f.endsWith(".java")) continue;
      const src = await fs.readFile(f, "utf8");
      if (src.includes("import dev.kpssos.contracts.generated.AccountStandingState")) importsGeneratedEnum = true;
      if (/enum\s+AccountStandingState\b/.test(src)) definesOwnEnum = true;
      // no other cross-runtime contract source — no hand-rolled wire literal list
      expect(src, `${path.basename(f)} must not hard-code the standing wire list`).not.toMatch(
        /"active"[\s\S]*"suspended"[\s\S]*"pending_deletion"[\s\S]*"terminated"/,
      );
    }
    expect(importsGeneratedEnum, "reuses dev.kpssos.contracts.generated.AccountStandingState").toBe(true);
    expect(definesOwnEnum, "does NOT redefine the standing enum").toBe(false);
  });

  it("the ArchUnit boundary keeps every OTHER Spring business context banned + Account Lifecycle in its lane", async () => {
    const archTest = await fs.readFile(
      path.join(REPO_ROOT, SPRING, "platform-app/src/test/java/dev/kpssos/platform/SpringFoundationBoundaryTest.java"),
      "utf8",
    );
    expect(archTest).toMatch(/no_business_context_package/);
    expect(archTest).toMatch(/only_neutral_contracts_are_consumed_from_outside/);
    expect(archTest).toMatch(/"\.\.platform\.account\.\."/); // named in the account-scoped rule
    expect(archTest).toMatch(/account_lifecycle_stays_in_its_lane/);
    expect(archTest).toMatch(/account_lifecycle_has_no_http_controller/);
    // later-wave contexts stay banned
    for (const ctx of ["preparation", "learning", "planner", "assessment", "questionbank"]) {
      expect(archTest).toMatch(new RegExp(`"\\.\\.platform\\.${ctx}\\.\\."`));
    }
  });

  it("the forbidden-token scan no longer bans `AccountStanding` (now a domain type) but still bans ke_role + later contexts", async () => {
    const tokenTest = await fs.readFile(
      path.join(REPO_ROOT, SPRING, "platform-app/src/test/java/dev/kpssos/platform/NoForbiddenSourceTokensTest.java"),
      "utf8",
    );
    expect(tokenTest).not.toMatch(/"AccountStanding"/); // legitimate Account Lifecycle domain type
    expect(tokenTest).toMatch(/"ke_role"/);
    expect(tokenTest).toMatch(/"PreparationProgress"/);
    expect(tokenTest).toMatch(/"GlobalLearnerKnowledge"/);
    expect(tokenTest).toMatch(/"SUPABASE_SERVICE_ROLE"/);
    expect(tokenTest).toMatch(/platform-account/); // the new module is scanned
  });

  it("W2-B provisions the account_lifecycle schema via a FORWARD-ONLY V003 (V001/V002 untouched)", async () => {
    const flywayDir = path.join(REPO_ROOT, SPRING, "platform-foundation/src/main/resources/db/migration");
    const files: string[] = [];
    for await (const f of walk(flywayDir)) files.push(path.basename(f));
    // The W1/W2-B historical migrations stay present under their exact original
    // names — Account Lifecycle evolves by ADDING forward migrations (V004+:
    // mutation-boundary hardening, initialization backfill, registration shadow,
    // staff allowlist, ...), never by renaming or removing an already-applied one
    // (SPRING_FOUNDATION_BASELINE.md: "ordered forward migrations"). Assert that
    // invariant directly instead of a fixed migration count that goes stale on
    // every legitimate addition.
    expect(files).toEqual(
      expect.arrayContaining([
        "V001__foundation_baseline.sql",
        "V002__hardening_failure_boundaries.sql",
        "V003__provision_account_lifecycle.sql",
      ]),
    );
    const versions = files
      .map((f) => {
        const m = f.match(/^V(\d+)__[a-z0-9_]+\.sql$/);
        expect(m, `unexpected migration filename shape: ${f}`).not.toBeNull();
        return Number(m![1]);
      })
      .sort((a, b) => a - b);
    // strictly monotonic, contiguous version numbers — no gaps, no duplicates,
    // no retroactive renumbering of an already-applied migration.
    expect(versions).toEqual(Array.from({ length: versions.length }, (_, i) => i + 1));
    const v001 = await fs.readFile(path.join(flywayDir, "V001__foundation_baseline.sql"), "utf8");
    const v002 = await fs.readFile(path.join(flywayDir, "V002__hardening_failure_boundaries.sql"), "utf8");
    expect(v001.toLowerCase(), "V001 stays foundation-only").not.toMatch(/account_lifecycle|account_standing/);
    expect(v002.toLowerCase(), "V002 stays foundation-only").not.toMatch(/account_lifecycle|account_standing/);

    const v003 = await fs.readFile(path.join(flywayDir, "V003__provision_account_lifecycle.sql"), "utf8");
    expect(v003).toMatch(/CREATE SCHEMA IF NOT EXISTS account_lifecycle/);
    // canonical standing states only — no invented state
    expect(v003).toMatch(/standing IN \('active', 'suspended', 'pending_deletion', 'terminated'\)/);
    expect(v003).not.toMatch(/'deleted'|'disabled'|'banned'|'locked'|'archived'/);
    // the single monotonic status/aggregate version clock, never negative
    expect(v003).toMatch(/status_version\s+BIGINT NOT NULL DEFAULT 0/);
    expect(v003).toMatch(/status_version >= 0/);
    // immutable audited transitions: append-only
    expect(v003).toMatch(/account_standing_transition/);
    expect(v003).toMatch(/append-only/i);
    expect(v003).toMatch(/BEFORE UPDATE OR DELETE/);
    // no auth.users FK, no cross-context FK, no ke_role
    expect(v003).not.toMatch(/REFERENCES\s+auth\.users|REFERENCES\s+public\./i);
    expect(v003).not.toMatch(/\bke_role\b/);
    // no backfill / Supabase enumeration / business rows
    expect(v003).not.toMatch(/INSERT INTO account_lifecycle/i);
  });

  it("W2-B introduces NO account command controller and NO account.* event producer outside the composition-absent W2-S1 events package", async () => {
    // W2-S1 (§M12.1 "account.status.changed domain events on the backbone") deliberately adds ONE producer seam: the
    // account outbox store + the foundation-relay factory in `account/events/`. The exemption is exactly those two
    // files, and they must stay composition-absent (no Spring stereotype / bean / listener / scheduler) and unreferenced
    // from any other main-source file. Every other account main file keeps the original W2-B fence unchanged.
    const accountDir = path.join(REPO_ROOT, SPRING, "platform-account/src/main");
    const EVENTS_PKG = "/dev/kpssos/platform/account/events/";
    const APPROVED_PRODUCER_FILES = ["AccountEventOutboxStore.java", "AccountEventRelays.java"];
    const PRODUCER = /\b(OutboxStore|OutboxRecord|EventBackbone|OutboxRelay|RelayRunner|ApplicationEventPublisher)\b|@EventListener|\.publish\s*\(/;
    const producerFiles: string[] = [];
    for await (const f of walk(accountDir)) {
      if (!f.endsWith(".java")) continue;
      const src = await fs.readFile(f, "utf8");
      const posix = f.split(path.sep).join("/");
      expect(src, `${path.basename(f)}: no HTTP controller`).not.toMatch(/@RestController|@Controller\b|@GetMapping|@PostMapping|@RequestMapping/);
      if (posix.includes(EVENTS_PKG)) {
        expect(APPROVED_PRODUCER_FILES, `${path.basename(f)}: unexpected file in the W2-S1 events package`).toContain(path.basename(f));
        // composition-absent: never a bean, never a listener / scheduler, never a Spring event publish
        expect(src, `${path.basename(f)}: W2-S1 producer must stay composition-absent`).not.toMatch(
          /@(Component|Service|Repository|Configuration|Bean|EventListener|Scheduled|Autowired)\b|ApplicationEventPublisher|@Import\b/,
        );
        if (PRODUCER.test(src)) producerFiles.push(path.basename(f));
      } else {
        // no event-producer wiring — no foundation outbox / backbone / relay, no Spring event publish
        expect(src, `${path.basename(f)}: no authoritative event producer`).not.toMatch(PRODUCER);
        expect(src, `${path.basename(f)}: must not reference the W2-S1 producer seam`).not.toMatch(/\bAccountEvent(OutboxStore|Relays)\b/);
      }
      // no Supabase Admin / enumeration / service_role
      expect(src, `${path.basename(f)}: no Supabase admin path`).not.toMatch(/service_role|AdminClient|auth\.admin|listUsers\(|enumerateUsers/i);
    }
    expect(producerFiles.sort()).toEqual(APPROVED_PRODUCER_FILES);
    // and no other Spring module's main source wires the seam (it is driven only by integration tests today)
    for (const mod of ["platform-app", "platform-foundation", "platform-preparation", "platform-curriculum", "platform-exam-catalog"]) {
      const dir = path.join(REPO_ROOT, SPRING, mod, "src/main");
      try {
        await fs.access(dir);
      } catch {
        continue;
      }
      for await (const f of walk(dir)) {
        if (!f.endsWith(".java")) continue;
        expect(await fs.readFile(f, "utf8"), `${mod}/${path.basename(f)}: W2-S1 producer must not be composed`).not.toMatch(/\bAccountEvent(OutboxStore|Relays)\b/);
      }
    }
  });
});

// --- helpers --------------------------------------------------------------

function collectProperties(defs: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node && typeof node === "object") {
      const obj = node as Record<string, unknown>;
      if (obj.properties && typeof obj.properties === "object") {
        for (const [k, v] of Object.entries(obj.properties as Record<string, unknown>)) out[k] = v;
      }
      for (const v of Object.values(obj)) visit(v);
    }
  };
  visit(defs);
  return out;
}

function collectPropertyNames(defs: Record<string, unknown>): string[] {
  return Object.keys(collectProperties(defs));
}

/** Every object KEY that appears anywhere in a schema node (used to assert absence of applicator keywords). */
function allSchemaKeywords(node: unknown, acc = new Set<string>()): Set<string> {
  if (Array.isArray(node)) node.forEach((n) => allSchemaKeywords(n, acc));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      acc.add(k);
      allSchemaKeywords(v, acc);
    }
  }
  return acc;
}

/** Deep-clone a schema node with every `description` / `$comment` / `title` removed. */
function stripDescriptions(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripDescriptions);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === "description" || k === "$comment" || k === "title") continue;
      out[k] = stripDescriptions(v);
    }
    return out;
  }
  return node;
}

/** Property KEYS that appear under a JSON Schema `"properties": { ... }` object in raw text. */
function extractJsonPropertyKeys(rawJson: string): string[] {
  const doc = JSON.parse(rawJson);
  return collectPropertyNames(doc.$defs ?? {});
}

/**
 * Java line / block / Javadoc comments removed, so a module name that is merely MENTIONED in a comment can never be
 * mistaken for an imported one. The `@Import` list holds class literals only — no string literals to protect.
 */
function stripJavaComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
}

/**
 * The simple class names listed by a Spring `@Import(...)` annotation: `@Import({ A.class, B.class })`, the
 * `value = { ... }` form or the single `@Import(A.class)` form — single-line or multi-line, trailing comma or not,
 * simple or fully-qualified. BOUNDED parsing: only the annotation's own argument is read, never the rest of the file
 * (whose `import` statements and Javadoc `{@link ...}` also name the modules).
 */
function importedModules(javaSource: string): string[] {
  const annotation = /@Import\s*\(\s*(?:value\s*=\s*)?(\{[^}]*\}|[\w.]+\.class)\s*\)/.exec(stripJavaComments(javaSource));
  if (!annotation) return [];
  return [...annotation[1].matchAll(/([\w.]+)\.class/g)].map((m) => m[1].split(".").pop() as string);
}

/** The modules the ONE Spring Boot app must import (W2-B). Any ADDITIONAL legitimate module is allowed. */
const REQUIRED_APP_MODULES = ["FoundationModule", "AccountLifecycleModule"] as const;

/** Which required modules the given Java source does NOT import (empty = all present). */
function missingRequiredModules(javaSource: string): string[] {
  const imported = new Set(importedModules(javaSource));
  return REQUIRED_APP_MODULES.filter((module) => !imported.has(module));
}

async function* walk(dir: string): AsyncGenerator<string> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(abs);
    else if (e.isFile()) yield abs;
  }
}
