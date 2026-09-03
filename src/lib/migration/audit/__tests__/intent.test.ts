/**
 * @fileoverview W0-C5 — audit-intent record: build, validate, serialize, integrity.
 */

import { describe, expect, it } from "vitest";
import {
  MIGRATION_AUDIT_ACTIONS,
  buildAuditIntent,
  serializeAuditIntent,
  validateAuditIntentInput,
  verifyAuditIntegrity,
  type MigrationAuditIntentInput,
} from "../index";

function baseInput(over: Partial<MigrationAuditIntentInput> = {}): MigrationAuditIntentInput {
  return {
    action: "PAUSE_BACKFILL",
    context: "learning",
    actor: { actorClass: "MIGRATION_WORKER", actorRef: "worker:learning-backfill-01" },
    correlationId: "corr-root-abc123",
    causationId: "cmd-42",
    reason: "pausing backfill for a schema hotfix",
    ticketRef: "MIG-42",
    ...over,
  };
}

const FIXED_CLOCK = () => new Date("2026-09-02T12:00:00.000Z");
const FIXED_ID = () => "11111111-1111-4111-8111-111111111111";

describe("validateAuditIntentInput — action + context + actor", () => {
  it("accepts a well-formed input for every canonical action (with the fields each requires)", () => {
    for (const action of MIGRATION_AUDIT_ACTIONS) {
      const input = baseInput({ action });
      if (action === "MANUAL_RECONCILIATION_OVERRIDE") continue; // needs a ref — covered elsewhere
      if (["START_BACKFILL", "CUTOVER", "ROLLBACK", "LEGACY_RETIREMENT"].includes(action)) {
        input.migrationStateBefore = "SHADOWING";
        input.requestedStateAfter = "READY_FOR_CUTOVER";
      }
      const result = validateAuditIntentInput(input);
      expect(result.valid, `${action}: ${result.errors.join("; ")}`).toBe(true);
    }
  });

  it("rejects an unknown / arbitrary action", () => {
    const result = validateAuditIntentInput(baseInput({ action: "DELETE_ALL_THE_THINGS" }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/not a canonical M39 migration action/);
  });

  it("accepts a known migration context or the platform pseudo-context; rejects others", () => {
    expect(validateAuditIntentInput(baseInput({ context: "planner" })).valid).toBe(true);
    expect(validateAuditIntentInput(baseInput({ context: "platform" })).valid).toBe(true);
    expect(validateAuditIntentInput(baseInput({ context: "made-up-context" })).valid).toBe(false);
    expect(validateAuditIntentInput(baseInput({ context: "" })).valid).toBe(false);
  });

  it("actor classes are bounded", () => {
    for (const actorClass of ["HUMAN_ADMIN", "MIGRATION_WORKER", "RECOVERY_OPERATOR", "SYSTEM"] as const) {
      expect(validateAuditIntentInput(baseInput({ actor: { actorClass, actorRef: "ref:x" } })).valid).toBe(true);
    }
    const bad = validateAuditIntentInput(
      baseInput({ actor: { actorClass: "SUPERUSER" as never, actorRef: "ref:x" } }),
    );
    expect(bad.valid).toBe(false);
    expect(bad.errors.join(" ")).toMatch(/actorClass/);
  });

  it("an arbitrary browser user_id is not sufficient authority — a raw email actorRef is rejected", () => {
    const result = validateAuditIntentInput(
      baseInput({ actor: { actorClass: "HUMAN_ADMIN", actorRef: "someone@example.com" } }),
    );
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/raw email/);
  });

  it("rejects a credential-shaped actorRef", () => {
    const result = validateAuditIntentInput(
      baseInput({ actor: { actorClass: "SYSTEM", actorRef: "eyJhbGciOiJIUzI1NiJ9.payload" } }),
    );
    expect(result.valid).toBe(false);
  });
});

describe("validateAuditIntentInput — lineage (§O10)", () => {
  it("requires a valid correlationId; causationId optional", () => {
    expect(validateAuditIntentInput(baseInput({ correlationId: "" })).valid).toBe(false);
    expect(validateAuditIntentInput(baseInput({ correlationId: "bad id with spaces" })).valid).toBe(false);
    expect(validateAuditIntentInput(baseInput({ causationId: null })).valid).toBe(true);
  });

  it("flags a causationId equal to the correlationId (lineage confusion)", () => {
    const result = validateAuditIntentInput(baseInput({ correlationId: "same-id", causationId: "same-id" }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/lineage confusion/);
  });
});

describe("validateAuditIntentInput — M8 state references", () => {
  it("state references must be canonical M8 states", () => {
    const bad = validateAuditIntentInput(
      baseInput({ action: "CUTOVER", migrationStateBefore: "ALMOST_DONE" as never, requestedStateAfter: "TARGET_AUTHORITY" }),
    );
    expect(bad.valid).toBe(false);
    expect(bad.errors.join(" ")).toMatch(/canonical M8 state/);
  });

  it("a non-state-affecting action must NOT carry requestedStateAfter", () => {
    const result = validateAuditIntentInput(
      baseInput({ action: "CREDENTIAL_GRANT", requestedStateAfter: "TARGET_AUTHORITY" }),
    );
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/does not move the M8 state/);
  });

  it("a state-affecting action's requestedStateAfter must differ from before", () => {
    const result = validateAuditIntentInput(
      baseInput({ action: "CUTOVER", migrationStateBefore: "TARGET_AUTHORITY", requestedStateAfter: "TARGET_AUTHORITY" }),
    );
    expect(result.valid).toBe(false);
  });

  it("does not require a state change for actions that don't move state", () => {
    expect(validateAuditIntentInput(baseInput({ action: "WRITER_FENCE", migrationStateBefore: "TARGET_AUTHORITY" })).valid).toBe(true);
  });
});

describe("validateAuditIntentInput — metadata secret safety", () => {
  it("rejects sensitive metadata keys (fail-closed)", () => {
    const result = validateAuditIntentInput(baseInput({ metadata: { access_token: "x", batchSize: 10 } }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/sensitive key/);
  });

  it("rejects raw Authorization header / token / password / DB URL as VALUES", () => {
    for (const [k, v] of [
      ["header", "Authorization: Bearer sk-abcdefabcdef012345"],
      ["blob", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.zzzzzzzzzzzz"],
      ["db", "postgres://user:hunter2@db.internal:5432/main"],
      ["k", "sbp_deadbeefdeadbeefdeadbeef"],
    ] as const) {
      const result = validateAuditIntentInput(baseInput({ metadata: { [k]: v } }));
      expect(result.valid, `${k}`).toBe(false);
      expect(result.errors.join(" ")).toMatch(/secret — rejected \(fail-closed\)/);
    }
  });

  it("rejects a secret-shaped reason", () => {
    const jwtLike = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZG1pbiJ9.c2lnbmF0dXJlXzEyMzQ1Ng";
    expect(validateAuditIntentInput(baseInput({ reason: `used ${jwtLike} to auth` })).valid).toBe(false);
  });

  it("bounds metadata (key count, value length, total size, scalars only)", () => {
    const tooManyKeys = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, i]));
    expect(validateAuditIntentInput(baseInput({ metadata: tooManyKeys })).valid).toBe(false);
    expect(validateAuditIntentInput(baseInput({ metadata: { big: "x".repeat(2000) } })).valid).toBe(false);
    expect(validateAuditIntentInput(baseInput({ metadata: { nested: { a: 1 } as never } })).valid).toBe(false);
  });

  it("accepts bounded safe metadata", () => {
    expect(
      validateAuditIntentInput(baseInput({ metadata: { batchSize: 500, shard: "s3", dryRun: false, tags: ["a", "b"] } }))
        .valid,
    ).toBe(true);
  });
});

describe("buildAuditIntent — a stable, immutable record", () => {
  it("has a stable id / action / actionName / context / actor / timestamps", () => {
    const { ok, intent } = buildAuditIntent(baseInput(), { now: FIXED_CLOCK, generateId: FIXED_ID });
    expect(ok).toBe(true);
    expect(intent).toMatchObject({
      schemaVersion: "1.0.0",
      id: "11111111-1111-4111-8111-111111111111",
      action: "PAUSE_BACKFILL",
      actionName: "migration.backfill.pause",
      context: "learning",
      actor: { actorClass: "MIGRATION_WORKER", actorRef: "worker:learning-backfill-01" },
      correlationId: "corr-root-abc123",
      causationId: "cmd-42",
      status: "INTENDED",
      affectsMigrationState: false,
      occurredAt: "2026-09-02T12:00:00.000Z",
    });
    expect(intent!.integrity.algorithm).toBe("sha256");
    expect(intent!.integrity.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns errors (not a record) for an invalid input", () => {
    const result = buildAuditIntent(baseInput({ action: "NONSENSE" }));
    expect(result.ok).toBe(false);
    expect(result.intent).toBeUndefined();
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("the same input + fixed clock/id produces a byte-identical serialization (deterministic)", () => {
    const a = buildAuditIntent(baseInput(), { now: FIXED_CLOCK, generateId: FIXED_ID }).intent!;
    const b = buildAuditIntent(baseInput(), { now: FIXED_CLOCK, generateId: FIXED_ID }).intent!;
    expect(serializeAuditIntent(a)).toBe(serializeAuditIntent(b));
    // key order in the input does not matter
    const reordered = buildAuditIntent(
      { ticketRef: "MIG-42", reason: "pausing backfill for a schema hotfix", causationId: "cmd-42", correlationId: "corr-root-abc123", actor: { actorRef: "worker:learning-backfill-01", actorClass: "MIGRATION_WORKER" }, context: "learning", action: "PAUSE_BACKFILL" },
      { now: FIXED_CLOCK, generateId: FIXED_ID },
    ).intent!;
    expect(serializeAuditIntent(reordered)).toBe(serializeAuditIntent(a));
  });

  it("integrity verifies, and a post-hoc mutation is detected", () => {
    const intent = buildAuditIntent(baseInput(), { now: FIXED_CLOCK, generateId: FIXED_ID }).intent!;
    expect(verifyAuditIntegrity(intent)).toBe(true);
    // stamping recordedAt does NOT break integrity (it is excluded from the hash)
    expect(verifyAuditIntegrity({ ...intent, recordedAt: "2026-09-02T12:00:01.000Z" })).toBe(true);
    // altering any audited field DOES
    expect(verifyAuditIntegrity({ ...intent, action: "CUTOVER" })).toBe(false);
    expect(verifyAuditIntegrity({ ...intent, context: "planner" })).toBe(false);
  });
});
