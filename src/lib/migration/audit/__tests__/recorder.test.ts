/**
 * @fileoverview W0-C5 — the recording seam: in-memory + local-durable file
 * adapters, redaction path, and the M8-safety guarantee that a persistence
 * failure never reports action success.
 */

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  FileMigrationAuditIntentRepository,
  InMemoryMigrationAuditIntentRepository,
  MigrationAuditRecorder,
  verifyAuditIntegrity,
  type MigrationAuditIntentInput,
  type MigrationAuditIntentRepository,
} from "../index";

function validInput(over: Partial<MigrationAuditIntentInput> = {}): MigrationAuditIntentInput {
  return {
    action: "START_BACKFILL",
    context: "planner",
    actor: { actorClass: "MIGRATION_WORKER", actorRef: "worker:planner-backfill-1" },
    correlationId: "corr-root-1",
    migrationStateBefore: "TARGET_BOOTSTRAPPING",
    requestedStateAfter: "BACKFILLING",
    ...over,
  };
}

const FIXED_ID = () => "22222222-2222-4222-8222-222222222222";
const FIXED_CLOCK = () => new Date("2026-09-02T09:00:00.000Z");

describe("MigrationAuditRecorder — in-memory", () => {
  it("records a valid intent and returns { recorded: true, intent }", async () => {
    const repo = new InMemoryMigrationAuditIntentRepository();
    const recorder = new MigrationAuditRecorder(repo, { now: FIXED_CLOCK, generateId: FIXED_ID });

    const result = await recorder.record(validInput());
    expect(result.recorded).toBe(true);
    if (result.recorded) {
      expect(result.intent.action).toBe("START_BACKFILL");
      expect(result.intent.recordedAt).toBe("2026-09-02T09:00:00.000Z");
      expect(verifyAuditIntegrity(result.intent)).toBe(true);
    }
    expect(repo.size()).toBe(1);
  });

  it("VALIDATION_FAILED for an unknown action / sensitive metadata — nothing persisted", async () => {
    const repo = new InMemoryMigrationAuditIntentRepository();
    const recorder = new MigrationAuditRecorder(repo);

    const badAction = await recorder.record(validInput({ action: "WIPE" }));
    expect(badAction).toMatchObject({ recorded: false, reason: "VALIDATION_FAILED" });

    const secretMeta = await recorder.record(validInput({ metadata: { authorization: "Bearer sk-abcdefabcdef01" } }));
    expect(secretMeta).toMatchObject({ recorded: false, reason: "VALIDATION_FAILED" });

    expect(repo.size()).toBe(0);
  });

  it("redactInsteadOfReject sanitizes and still records", async () => {
    const repo = new InMemoryMigrationAuditIntentRepository();
    const recorder = new MigrationAuditRecorder(repo, { redactInsteadOfReject: true });
    const jwtLike = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJlMTIzNDU2";
    const result = await recorder.record(
      validInput({
        metadata: { token: "supersecret", batchSize: 500, note: `saw ${jwtLike} in logs` },
        reason: `used ${jwtLike} to auth`,
      }),
    );
    expect(result.recorded).toBe(true);
    if (result.recorded) {
      expect("token" in result.intent.metadata).toBe(false); // sensitive key dropped
      expect(result.intent.metadata.batchSize).toBe(500);
      expect(result.intent.metadata.note).toBe("[REDACTED]"); // secret-shaped value
      expect(result.intent.reason).toBe("[REDACTED]");
    }
  });

  it("a persistence failure returns { recorded: false } — NEVER anything readable as action success", async () => {
    const explodingRepo: MigrationAuditIntentRepository = {
      async append() {
        throw new Error("disk full");
      },
      async list() {
        return [];
      },
    };
    const recorder = new MigrationAuditRecorder(explodingRepo);
    const result = await recorder.record(validInput());

    expect(result.recorded).toBe(false);
    expect(result).toEqual({ recorded: false, reason: "PERSISTENCE_FAILED", errors: ["disk full"] });
    // structurally: the failure branch has no `intent` and no truthy success-ish field
    expect("intent" in result).toBe(false);
    expect(JSON.stringify(result)).not.toMatch(/"(ok|success|applied|executed|committed)":\s*true/i);
  });
});

describe("MigrationAuditRecorder — local durable file adapter", () => {
  let dir: string;
  let filePath: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "kpss-c5-audit-"));
    filePath = join(dir, "nested", "migration-audit-intent.jsonl");
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("appends JSONL that survives a fresh repository instance (durable)", async () => {
    const writer = new MigrationAuditRecorder(new FileMigrationAuditIntentRepository(filePath), {
      generateId: FIXED_ID,
      now: FIXED_CLOCK,
    });
    const r1 = await writer.record(validInput());
    const r2 = await writer.record(
      validInput({ action: "PAUSE_BACKFILL", requestedStateAfter: undefined, migrationStateBefore: "BACKFILLING", correlationId: "corr-root-2" }),
    );
    expect(r1.recorded && r2.recorded).toBe(true);

    // brand-new repo instance reads the same file back
    const reader = new FileMigrationAuditIntentRepository(filePath);
    const all = await reader.list();
    expect(all).toHaveLength(2);
    expect(all.every((rec) => verifyAuditIntegrity(rec))).toBe(true);

    const onDisk = await readFile(filePath, "utf8");
    expect(onDisk.trim().split("\n")).toHaveLength(2);
    expect(onDisk).not.toContain("\n\n");
  });

  it("list() filters by action / context / correlationId, newest first", async () => {
    const reader = new FileMigrationAuditIntentRepository(filePath);
    expect(await reader.list({ action: "PAUSE_BACKFILL" })).toHaveLength(1);
    expect(await reader.list({ context: "planner" })).toHaveLength(2);
    expect(await reader.list({ correlationId: "corr-root-2" })).toHaveLength(1);
    expect(await reader.list({ limit: 1 })).toHaveLength(1);
  });

  it("list() returns [] for a path that does not exist yet", async () => {
    const reader = new FileMigrationAuditIntentRepository(join(dir, "does-not-exist.jsonl"));
    expect(await reader.list()).toEqual([]);
  });

  it("skips a corrupt / tampered line rather than failing the whole read", async () => {
    const p = join(dir, "corrupt.jsonl");
    const recorder = new MigrationAuditRecorder(new FileMigrationAuditIntentRepository(p), { generateId: FIXED_ID, now: FIXED_CLOCK });
    await recorder.record(validInput());
    const { appendFile } = await import("node:fs/promises");
    await appendFile(p, `not json\n{"id":"x","integrity":{"algorithm":"sha256","hash":"deadbeef"}}\n`, "utf8");
    const records = await new FileMigrationAuditIntentRepository(p).list();
    expect(records).toHaveLength(1); // only the well-formed, integrity-valid record
  });
});
