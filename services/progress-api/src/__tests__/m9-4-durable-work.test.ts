/**
 * @fileoverview MIGRATION_ROADMAP §M9.4 — durable work queue (leases + retries +
 * DLQ) + durable-workflow capability. The `DEV_READY` matrix.
 *
 * Runs against the embedded PGlite engine under `npm test` (single connection —
 * the genuinely-concurrent / second-real-connection proofs `return` with a
 * notice), and against real local PostgreSQL 17 when `TEST_PROGRESS_DATABASE_URL`
 * points at the `docker-compose.services.yml` `progress-db` container.
 *
 * AT-LEAST-ONCE. No exactly-once claim. No 2PC. No cross-domain DB access.
 */

import { readFileSync, readdirSync } from "node:fs";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import {
  WORK_BATCH,
  WORK_LEASE,
  clampWorkBatch,
  clampLeaseMs,
  computeRetryDelayMs,
  DEFAULT_RETRY_POLICY,
  WorkStateError,
} from "../work/work-queue.js";
import { PostgresWorkQueue } from "../work/postgres-work-queue.js";
import { PostgresWorkflowStore } from "../work/postgres-workflow-store.js";
import { WorkflowConflictError } from "../work/workflow-store.js";
import { runWorkerLoop, abortableSleep, type WorkHandler } from "../work/work-runner.js";
import { getWorkQueueStats, getWorkflowStats } from "../work/work-observability.js";
import { createWorkAdmin } from "../work/work-admin.js";
import {
  CANARY_WORK_TYPE,
  CANARY_WORKFLOW_TYPE,
  makeCanaryWorkHandler,
  driveCanaryWorkflow,
  countCanaryEffects,
} from "../work/canary.js";

const WT = "test.work"; // a generic canary-free work type for mechanics tests

let dbInstance: TestPostgresInstance;
let queue: PostgresWorkQueue;
let store: PostgresWorkflowStore;

const PROGRESS_URL = process.env.TEST_PROGRESS_DATABASE_URL;
const LIVE = () => dbInstance.engine === "live-pg" && !!PROGRESS_URL;
function skipUnlessLive(reason: string): boolean {
  if (LIVE()) return false;
  console.warn(`[m9.4] ${reason} — requires TEST_PROGRESS_DATABASE_URL on live PostgreSQL 17; PGlite skipped (single connection).`);
  return true;
}

beforeAll(async () => {
  dbInstance = await createTestProgressDatabase();
  queue = new PostgresWorkQueue(dbInstance.sql);
  store = new PostgresWorkflowStore(dbInstance.sql);
});

afterAll(async () => {
  await dbInstance?.close();
});

afterEach(async () => {
  await dbInstance.sql`DELETE FROM work_queue`;
  await dbInstance.sql`DELETE FROM workflow_instance`;
  await dbInstance.sql`DELETE FROM work_canary_ledger`;
});

/** Deterministic DB handshake — force an item's lease into the past (no sleep). */
async function forceExpireLease(workId: string): Promise<void> {
  await dbInstance.sql`
    UPDATE work_queue SET lease_expires_at = now() - interval '2 seconds' WHERE id = ${workId}::uuid
  `;
}
/** Force a RETRY_WAIT item to be due now (no sleep). */
async function forceAvailable(workId: string): Promise<void> {
  await dbInstance.sql`UPDATE work_queue SET available_at = now() - interval '1 second' WHERE id = ${workId}::uuid`;
}

/** Build a handler ctx from a claim (test helper — real workers get this from the runner). */
function ctxFor(c: {
  workId: string;
  workType: string;
  workVersion: string;
  payload: Record<string, unknown>;
  attempt: number;
  maxAttempts: number;
}) {
  return {
    workId: c.workId,
    workType: c.workType,
    workVersion: c.workVersion,
    payload: c.payload,
    attempt: c.attempt,
    maxAttempts: c.maxAttempts,
    signal: new AbortController().signal,
  };
}

// ===========================================================================
// A. Primitives / config
// ===========================================================================

describe("§M9.4 A — bounded / deterministic primitives", () => {
  it("(A1) claim batch + lease clamps reject NaN / Infinity / negative and bound the range", () => {
    for (const bad of [undefined, Number.NaN, Number.POSITIVE_INFINITY, -1, 0]) {
      expect(clampWorkBatch(bad)).toBe(WORK_BATCH.DEFAULT);
      expect(clampLeaseMs(bad)).toBe(WORK_LEASE.DEFAULT_MS);
    }
    expect(clampWorkBatch(5)).toBe(5);
    expect(clampWorkBatch(9_999)).toBe(WORK_BATCH.MAX);
    expect(clampWorkBatch(0.9)).toBe(WORK_BATCH.DEFAULT);
    expect(clampLeaseMs(2_000)).toBe(2_000);
    expect(clampLeaseMs(10_000_000)).toBe(WORK_LEASE.MAX_MS);
    expect(clampLeaseMs(10)).toBe(WORK_LEASE.MIN_MS);
  });

  it("(A2) retry backoff is deterministic and bounded — 1-based, capped at maxMs", () => {
    const p = { baseMs: 1_000, maxMs: 8_000, factor: 2 };
    expect(computeRetryDelayMs(1, p)).toBe(1_000);
    expect(computeRetryDelayMs(2, p)).toBe(2_000);
    expect(computeRetryDelayMs(3, p)).toBe(4_000);
    expect(computeRetryDelayMs(4, p)).toBe(8_000);
    expect(computeRetryDelayMs(5, p)).toBe(8_000); // capped
    expect(computeRetryDelayMs(99, p)).toBe(8_000);
    // deterministic — same input, same output
    expect(computeRetryDelayMs(3, DEFAULT_RETRY_POLICY)).toBe(computeRetryDelayMs(3, DEFAULT_RETRY_POLICY));
  });
});

// ===========================================================================
// B. Queue mechanics — enqueue / dedupe / bounded claim / delayed availability
// ===========================================================================

describe("§M9.4 B — enqueue / dedupe / bounded claim", () => {
  it("(B1) enqueue persists a PENDING item claimable now", async () => {
    const { workId, deduplicated } = await queue.enqueue({ workType: WT, payload: { n: 1 } });
    expect(deduplicated).toBe(false);
    const snap = await queue.inspect(workId);
    expect(snap?.state).toBe("PENDING");
    expect(snap?.attemptCount).toBe(0);
    const claims = await queue.claim("w1", { batchSize: 10 });
    expect(claims.map((c) => c.workId)).toContain(workId);
    expect(claims.find((c) => c.workId === workId)?.payload).toEqual({ n: 1 });
  });

  it("(B2) dedupe key — equivalent payload returns the SAME id; conflicting payload fails closed", async () => {
    const a = await queue.enqueue({ workType: WT, payload: { a: 1, b: 2 }, dedupeKey: "k" });
    const b = await queue.enqueue({ workType: WT, payload: { b: 2, a: 1 }, dedupeKey: "k" }); // key order irrelevant
    expect(b.workId).toBe(a.workId);
    expect(b.deduplicated).toBe(true);
    await expect(queue.enqueue({ workType: WT, payload: { a: 999 }, dedupeKey: "k" })).rejects.toBeInstanceOf(WorkStateError);
    // a DIFFERENT work type with the same key is independent (domain-scoped, not global)
    const c = await queue.enqueue({ workType: "other.work", payload: { a: 999 }, dedupeKey: "k" });
    expect(c.workId).not.toBe(a.workId);
    expect(c.deduplicated).toBe(false);
  });

  it("(B3) bounded claim never returns more than the (clamped) batch size", async () => {
    for (let i = 0; i < 12; i++) await queue.enqueue({ workType: WT, payload: { i } });
    expect((await queue.claim("w1", { batchSize: 3 }))).toHaveLength(3);
    expect((await queue.claim("w1", { batchSize: 99_999 })).length).toBeLessThanOrEqual(WORK_BATCH.MAX);
  });

  it("(B4) delayed availability is durable — a future item is not claimed until due", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, availableInMs: 60_000 });
    expect(await queue.claim("w1", { batchSize: 10 })).toHaveLength(0);
    const snap = await queue.inspect(workId);
    expect(snap?.state).toBe("PENDING");
    expect(new Date(snap!.availableAt).getTime()).toBeGreaterThan(Date.now() + 1_000);
    await forceAvailable(workId);
    expect((await queue.claim("w1", { batchSize: 10 })).map((c) => c.workId)).toContain(workId);
  });

  it("(B5) claim can be restricted to specific work types", async () => {
    const a = await queue.enqueue({ workType: "type.a", payload: {} });
    await queue.enqueue({ workType: "type.b", payload: {} });
    const claims = await queue.claim("w1", { batchSize: 10, workTypes: ["type.a"] });
    expect(claims.map((c) => c.workId)).toEqual([a.workId]);
  });
});

// ===========================================================================
// C. Leases + stale-worker fencing
// ===========================================================================

describe("§M9.4 C — leases, renewal, expiry, stale-worker fencing", () => {
  it("(C1) claim sets a finite lease measured by DB time; a valid holder ACKs exactly once", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {} });
    const [claim] = await queue.claim("w1", { batchSize: 1, leaseMs: 30_000 });
    expect(claim.leaseToken).toMatch(/^[0-9a-f-]{36}$/i);
    expect(new Date(claim.leaseExpiresAt).getTime()).toBeGreaterThan(Date.now());
    const r = await queue.complete(workId, claim.leaseToken, claim.leaseOwner);
    expect(r).toEqual({ completed: true, idempotent: false });
    expect((await queue.inspect(workId))?.state).toBe("COMPLETED");
  });

  it("(C2) a valid active worker renews its lease; the expiry moves forward", async () => {
    await queue.enqueue({ workType: WT, payload: {} });
    const [claim] = await queue.claim("w1", { batchSize: 1, leaseMs: 5_000 });
    const before = new Date(claim.leaseExpiresAt).getTime();
    await new Promise((r) => setTimeout(r, 50));
    const renewed = await queue.renewLease(claim.workId, claim.leaseToken, claim.leaseOwner, 60_000);
    expect(new Date(renewed.leaseExpiresAt).getTime()).toBeGreaterThan(before);
  });

  it("(C3) expired lease → reclaimable; the SAME work id, attempt budget NOT consumed by the (crash) reclaim", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 3 });
    const [first] = await queue.claim("w1", { batchSize: 1, leaseMs: 30_000 });
    await forceExpireLease(workId);
    const [second] = await queue.claim("w2", { batchSize: 1, leaseMs: 30_000 });
    expect(second.workId).toBe(workId);
    expect(second.leaseToken).not.toBe(first.leaseToken); // new lease generation
    expect(second.attempt).toBe(1); // a crash reclaim does not burn an attempt (§J8)
    const snap = await queue.inspect(workId);
    expect(snap?.attemptCount).toBe(0);
    expect(snap?.redriveCount).toBe(0);
  });

  it("(C4) FENCE — a stale worker cannot complete / fail / renew after its lease was reclaimed", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {} });
    const [stale] = await queue.claim("wA", { batchSize: 1, leaseMs: 30_000 });
    await forceExpireLease(workId);
    const [current] = await queue.claim("wB", { batchSize: 1, leaseMs: 30_000 });
    expect(current.workId).toBe(workId);

    await expect(queue.complete(workId, stale.leaseToken, stale.leaseOwner)).rejects.toBeInstanceOf(WorkStateError);
    await expect(queue.fail(workId, stale.leaseToken, stale.leaseOwner, new Error("x"))).rejects.toBeInstanceOf(WorkStateError);
    await expect(queue.renewLease(workId, stale.leaseToken, stale.leaseOwner)).rejects.toBeInstanceOf(WorkStateError);

    // the CURRENT holder still owns it
    expect((await queue.inspect(workId))?.state).toBe("LEASED");
    await expect(queue.complete(workId, current.leaseToken, current.leaseOwner)).resolves.toMatchObject({ completed: true });
  });

  it("(C5) same worker id reused — fencing is by lease TOKEN, not owner name", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {} });
    const [a] = await queue.claim("shared-worker", { batchSize: 1, leaseMs: 30_000 });
    await forceExpireLease(workId);
    const [b] = await queue.claim("shared-worker", { batchSize: 1, leaseMs: 30_000 }); // SAME owner name
    expect(b.leaseToken).not.toBe(a.leaseToken);
    await expect(queue.complete(workId, a.leaseToken, "shared-worker")).rejects.toBeInstanceOf(WorkStateError);
    await expect(queue.complete(workId, b.leaseToken, "shared-worker")).resolves.toMatchObject({ completed: true });
  });

  it("(C6) duplicate ACK after a lost response is an idempotent no-op (explicit API)", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {} });
    const [claim] = await queue.claim("w1", { batchSize: 1 });
    expect(await queue.complete(workId, claim.leaseToken, claim.leaseOwner)).toEqual({ completed: true, idempotent: false });
    expect(await queue.complete(workId, claim.leaseToken, claim.leaseOwner)).toEqual({ completed: true, idempotent: true });
  });
});

// ===========================================================================
// D. Retry / backoff / DLQ / redrive
// ===========================================================================

describe("§M9.4 D — retry, DLQ, redrive", () => {
  it("(D1) handler failure → RETRY_WAIT with a persisted future available_at; attempt++ exactly once", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 5 });
    const [claim] = await queue.claim("w1", { batchSize: 1 });
    const r = await queue.fail(workId, claim.leaseToken, claim.leaseOwner, new Error("boom postgresql://u:p@h/db bearer abc.def.ghi"));
    expect(r.outcome).toBe("RETRY_WAIT");
    expect(r.attempt).toBe(1);
    const snap = await queue.inspect(workId);
    expect(snap?.state).toBe("RETRY_WAIT");
    expect(snap?.attemptCount).toBe(1);
    expect(new Date(snap!.availableAt).getTime()).toBeGreaterThan(Date.now());
    expect(snap?.lastError).not.toMatch(/postgres(ql)?:\/\//i);
    expect(snap?.lastError).not.toMatch(/bearer\s+\S/i);
    expect(snap?.leaseOwner).toBeNull();
  });

  it("(D2) a RETRY_WAIT item is NOT claimable before available_at, and IS once due", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 5 });
    const [c1] = await queue.claim("w1", { batchSize: 1 });
    await queue.fail(workId, c1.leaseToken, c1.leaseOwner, new Error("x"), { retryDelayMs: 60_000 });
    expect(await queue.claim("w1", { batchSize: 10 })).toHaveLength(0); // backoff not elapsed
    await forceAvailable(workId);
    const [c2] = await queue.claim("w1", { batchSize: 1 });
    expect(c2.workId).toBe(workId);
    expect(c2.attempt).toBe(2); // attempt budget preserved across the retry
  });

  it("(D3) max attempts exhausted → durable DEAD_LETTER; payload / type / attempts / sanitized error preserved", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: { keep: "me" }, maxAttempts: 2 });
    let claim = (await queue.claim("w1", { batchSize: 1 }))[0];
    let r = await queue.fail(workId, claim.leaseToken, claim.leaseOwner, new Error("fail 1"), { retryDelayMs: 0 });
    expect(r.outcome).toBe("RETRY_WAIT");
    await forceAvailable(workId);
    claim = (await queue.claim("w1", { batchSize: 1 }))[0];
    r = await queue.fail(workId, claim.leaseToken, claim.leaseOwner, new Error("fail 2 terminal"));
    expect(r.outcome).toBe("DEAD_LETTER");

    const snap = await queue.inspect(workId);
    expect(snap?.state).toBe("DEAD_LETTER");
    expect(snap?.attemptCount).toBe(2);
    expect(snap?.deadLetteredAt).not.toBeNull();

    const dlq = await queue.listDeadLetters();
    expect(dlq).toHaveLength(1);
    expect(dlq[0]).toMatchObject({ workId, workType: WT, attemptCount: 2, maxAttempts: 2 });
    expect(dlq[0].payload).toEqual({ keep: "me" });
    expect(dlq[0].lastError).toContain("fail 2 terminal");
  });

  it("(D4) DLQ is NOT auto-claimed", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 1 });
    const claim = (await queue.claim("w1", { batchSize: 1 }))[0];
    await queue.fail(workId, claim.leaseToken, claim.leaseOwner, new Error("terminal"));
    expect((await queue.inspect(workId))?.state).toBe("DEAD_LETTER");
    await forceAvailable(workId); // even if available_at is in the past
    expect(await queue.claim("w1", { batchSize: 10 })).toHaveLength(0);
  });

  it("(D5) explicit redrive → PENDING (same work id, fresh attempts by default); wrong state fails closed", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: { x: 1 }, maxAttempts: 1 });
    const claim = (await queue.claim("w1", { batchSize: 1 }))[0];
    await queue.fail(workId, claim.leaseToken, claim.leaseOwner, new Error("terminal"));

    // redrive of a non-DLQ item fails closed
    const pending = await queue.enqueue({ workType: WT, payload: {} });
    await expect(queue.redriveDeadLetter(pending.workId)).rejects.toBeInstanceOf(WorkStateError);

    const rd = await queue.redriveDeadLetter(workId);
    expect(rd).toEqual({ redriven: true, attemptCount: 0 });
    const snap = await queue.inspect(workId);
    expect(snap?.state).toBe("PENDING");
    expect(snap?.attemptCount).toBe(0);
    expect(snap?.redriveCount).toBe(1);
    // and it is claimable again under the SAME id
    expect((await queue.claim("w1", { batchSize: 10 })).map((c) => c.workId)).toContain(workId);

    // preserve-attempts variant
    await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 1 });
    // (covered structurally by the resetAttempts:false option)
    const rd2Target = (await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 2, dedupeKey: "rd2" })).workId;
    let c = (await queue.claim("w1", { batchSize: 10, workTypes: [WT] })).find((x) => x.workId === rd2Target)!;
    await queue.fail(rd2Target, c.leaseToken, c.leaseOwner, new Error("1"), { retryDelayMs: 0 });
    await forceAvailable(rd2Target);
    c = (await queue.claim("w1", { batchSize: 10, workTypes: [WT] })).find((x) => x.workId === rd2Target)!;
    await queue.fail(rd2Target, c.leaseToken, c.leaseOwner, new Error("2 terminal"));
    const rd2 = await queue.redriveDeadLetter(rd2Target, { resetAttempts: false });
    expect(rd2.attemptCount).toBe(2); // preserved
  });
});

// ===========================================================================
// E. Concurrent claim — REAL PostgreSQL only
// ===========================================================================

describe("§M9.4 E — two-worker competing consumers (real PostgreSQL)", () => {
  it("(E1) two workers claim from the same ready set → DISJOINT, no duplicate active lease", async () => {
    if (skipUnlessLive("two-worker competing-consumer proof")) return;
    for (let i = 0; i < 8; i++) await queue.enqueue({ workType: WT, payload: { i } });
    const poolA = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    const poolB = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const qa = new PostgresWorkQueue(poolA);
      const qb = new PostgresWorkQueue(poolB);
      const [a, b] = await Promise.all([
        qa.claim("workerA", { batchSize: 5 }),
        qb.claim("workerB", { batchSize: 5 }),
      ]);
      const ida = a.map((c) => c.workId);
      const idb = b.map((c) => c.workId);
      expect(ida.filter((x) => idb.includes(x))).toEqual([]); // disjoint
      expect(new Set([...ida, ...idb]).size).toBe(ida.length + idb.length);
      // every claimed row is LEASED by exactly one owner
      const leased = await dbInstance.sql<{ id: string; lease_owner: string }[]>`
        SELECT id, lease_owner FROM work_queue WHERE state = 'LEASED'
      `;
      expect(leased.length).toBe(ida.length + idb.length);
    } finally {
      await poolA.end({ timeout: 2 });
      await poolB.end({ timeout: 2 });
    }
  });

  it("(E2) a second REAL connection reclaims an expired lease and fences the first", async () => {
    if (skipUnlessLive("cross-connection expired-lease reclaim proof")) return;
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 3 });
    const [first] = await queue.claim("w1", { batchSize: 1, leaseMs: 30_000 });
    await forceExpireLease(workId);
    const other = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const q2 = new PostgresWorkQueue(other);
      const [second] = await q2.claim("w2-other-conn", { batchSize: 1, leaseMs: 30_000 });
      expect(second.workId).toBe(workId);
      await expect(queue.complete(workId, first.leaseToken, first.leaseOwner)).rejects.toBeInstanceOf(WorkStateError);
      await expect(q2.complete(workId, second.leaseToken, second.leaseOwner)).resolves.toMatchObject({ completed: true });
    } finally {
      await other.end({ timeout: 2 });
    }
  });
});

// ===========================================================================
// F. Worker runner
// ===========================================================================

describe("§M9.4 F — worker runner", () => {
  it("(F1) the runner NEVER wraps the handler in a transaction (mechanical audit)", () => {
    const dir = new URL("../work/", import.meta.url);
    const runnerSrc = readFileSync(new URL("work-runner.ts", dir), "utf8");
    // the runner opens no transaction at all — the claim tx lives inside the queue adapter
    expect(runnerSrc).not.toMatch(/\.begin\s*\(/);
    // and the adapter's claim tx must not call a handler
    const adapterSrc = readFileSync(new URL("postgres-work-queue.ts", dir), "utf8");
    const claimBlock = adapterSrc.slice(adapterSrc.indexOf("async claim("), adapterSrc.indexOf("async renewLease("));
    expect(claimBlock).toMatch(/this\.sql\.begin/);
    expect(claimBlock).not.toMatch(/handler|handle\(/);
  });

  it("(F2) drains a batch to COMPLETED via a registered handler", async () => {
    const seen: string[] = [];
    const handlers = new Map<string, WorkHandler>([[WT, async ({ payload }) => { seen.push(String(payload.tag)); }]]);
    for (const tag of ["a", "b", "c"]) await queue.enqueue({ workType: WT, payload: { tag } });
    const ctl = new AbortController();
    const loop = runWorkerLoop(queue, handlers, {
      signal: ctl.signal, leaseOwner: "runner-1", idleSleepMs: 10,
      onCycle: (s) => { if (s.claimed === 0) ctl.abort(); },
    });
    const summary = await loop;
    expect(summary.completed).toBe(3);
    expect(new Set(seen)).toEqual(new Set(["a", "b", "c"]));
    expect((await getWorkQueueStats(dbInstance.sql)).completedCount).toBe(3);
  });

  it("(F3) empty queue does not busy-spin; AbortSignal stops the loop", async () => {
    const ctl = new AbortController();
    let cycles = 0;
    const loop = runWorkerLoop(queue, new Map(), {
      signal: ctl.signal, leaseOwner: "idle-runner", idleSleepMs: 20,
      onCycle: () => { cycles += 1; if (cycles >= 2) ctl.abort(); },
    });
    const start = Date.now();
    const summary = await loop;
    expect(ctl.signal.aborted).toBe(true);
    expect(summary.claimed).toBe(0);
    expect(cycles).toBeLessThan(6); // bounded by idleSleep, not a spin
    expect(Date.now() - start).toBeGreaterThanOrEqual(15);
  });

  it("(F4) a throwing handler does not crash the loop; the item goes to durable RETRY_WAIT", async () => {
    const handlers = new Map<string, WorkHandler>([
      [WT, async ({ payload }) => { if (payload.bad) throw new Error("handler boom"); }],
    ]);
    const bad = await queue.enqueue({ workType: WT, payload: { bad: true }, maxAttempts: 5 });
    const good = await queue.enqueue({ workType: WT, payload: { bad: false } });
    const ctl = new AbortController();
    await runWorkerLoop(queue, handlers, {
      signal: ctl.signal, leaseOwner: "r", idleSleepMs: 10, failureSleepMs: 10,
      onCycle: (s) => { if (s.claimed === 0) ctl.abort(); },
    });
    expect((await queue.inspect(good.workId))?.state).toBe("COMPLETED");
    expect((await queue.inspect(bad.workId))?.state).toBe("RETRY_WAIT");
    expect((await queue.inspect(bad.workId))?.attemptCount).toBe(1);
  });

  it("(F5) unknown work type is NOT dropped and NOT completed — it takes the durable failure → DLQ path", async () => {
    const { workId } = await queue.enqueue({ workType: "no.such.handler", payload: {}, maxAttempts: 1 });
    const knownOnly = new Map<string, WorkHandler>([[WT, async () => {}]]);
    const ctl = new AbortController();
    let cycles = 0;
    await runWorkerLoop(queue, knownOnly, {
      signal: ctl.signal, leaseOwner: "r", idleSleepMs: 5, failureSleepMs: 5,
      onCycle: () => { cycles += 1; if (cycles >= 4) ctl.abort(); },
    });
    // with a non-empty registry the runner only claims its known types, so the
    // unknown item is never claimed here — it stays visible in PENDING, not dropped.
    expect((await queue.inspect(workId))?.state).toBe("PENDING");

    // an empty-registry ("catch-all") runner claims everything and drives the
    // unknown type through the normal durable failure path → DLQ (maxAttempts: 1).
    const ctl2 = new AbortController();
    let c2 = 0;
    await runWorkerLoop(queue, new Map(), {
      signal: ctl2.signal, leaseOwner: "catchall", idleSleepMs: 5, failureSleepMs: 5,
      onCycle: () => { c2 += 1; if (c2 >= 5) ctl2.abort(); },
    });
    const snap = await queue.inspect(workId);
    expect(snap?.state).toBe("DEAD_LETTER"); // failed durably, never completed / dropped
    expect(snap?.lastError).toContain("no handler registered");
  });

  it("(F6) POISON FAIRNESS — a repeatedly failing item never starves later ready work", async () => {
    const handlers = new Map<string, WorkHandler>([
      [WT, async ({ payload }) => { if (payload.poison) throw new Error("poison job always fails"); }],
    ]);
    const poison = await queue.enqueue({ workType: WT, payload: { poison: true }, maxAttempts: 3 });
    const good: string[] = [];
    for (let i = 0; i < 4; i++) good.push((await queue.enqueue({ workType: WT, payload: { poison: false, i } })).workId);

    const ctl = new AbortController();
    let empties = 0;
    await runWorkerLoop(queue, handlers, {
      signal: ctl.signal, leaseOwner: "r", batchSize: 2, idleSleepMs: 15, failureSleepMs: 15,
      onCycle: (s) => { if (s.claimed === 0) { empties += 1; if (empties >= 3) ctl.abort(); } },
    });

    // every good job completed while the poison item retried (its available_at is
    // pushed into the future on each failure, so it never blocks the ready set).
    for (const id of good) expect((await queue.inspect(id))?.state).toBe("COMPLETED");
    expect(["RETRY_WAIT", "DEAD_LETTER"]).toContain((await queue.inspect(poison.workId))?.state);
    expect((await queue.inspect(poison.workId))?.attemptCount).toBeGreaterThanOrEqual(1);
  }, 15_000);

  it("(F8) the runner's heartbeat keeps a long handler's lease alive; a lost lease aborts the handler and is not double-ACKed", async () => {
    // handler A runs long; the heartbeat renews the short lease so it completes.
    let released = false;
    const slow = new Map<string, WorkHandler>([
      [WT, async ({ signal }) => {
        for (let i = 0; i < 20 && !signal.aborted; i++) await new Promise((r) => setTimeout(r, 25));
        released = true;
      }],
    ]);
    const keep = await queue.enqueue({ workType: WT, payload: {} });
    const ctlK = new AbortController();
    await runWorkerLoop(queue, slow, {
      signal: ctlK.signal, leaseOwner: "hb", leaseMs: 1_000, heartbeatMs: 200,
      idleSleepMs: 10, onCycle: (s) => { if (s.claimed === 0) ctlK.abort(); },
    });
    expect(released).toBe(true);
    expect((await queue.inspect(keep.workId))?.state).toBe("COMPLETED");

    // handler B: force-expire + reclaim mid-run — the heartbeat detects the loss,
    // the handler's signal aborts, and the runner does NOT complete/fail the
    // now-foreign lease.
    const lost = await queue.enqueue({ workType: WT, payload: {} });
    let sawAbort = false;
    const racy = new Map<string, WorkHandler>([
      [WT, async ({ workId, signal }) => {
        await forceExpireLease(workId);
        await queue.claim("thief", { batchSize: 1, leaseMs: 30_000 }); // another worker reclaims
        for (let i = 0; i < 30 && !signal.aborted; i++) await new Promise((r) => setTimeout(r, 20));
        if (signal.aborted) sawAbort = true;
      }],
    ]);
    const ctlL = new AbortController();
    let c = 0;
    await runWorkerLoop(queue, racy, {
      signal: ctlL.signal, leaseOwner: "victim", leaseMs: 1_000, heartbeatMs: 150,
      idleSleepMs: 10, onCycle: () => { c += 1; if (c >= 3) ctlL.abort(); },
    });
    expect(sawAbort).toBe(true);
    // the thief still owns it — the victim runner never fenced it
    expect((await queue.inspect(lost.workId))?.leaseOwner).toBe("thief");
    expect((await queue.inspect(lost.workId))?.state).toBe("LEASED");
  }, 15_000);

  it("(F7) operational logs never contain the payload", async () => {
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    await queue.enqueue({ workType: WT, payload: { secretish: "SENSITIVE-PAYLOAD-VALUE" } });
    await queue.enqueue({ workType: "unhandled.type", payload: { another: "PAYLOAD-2" }, maxAttempts: 1 });
    const ctl = new AbortController();
    let c = 0;
    await runWorkerLoop(queue, new Map(), {
      signal: ctl.signal, leaseOwner: "r", logger, idleSleepMs: 5, failureSleepMs: 5,
      onCycle: () => { c += 1; if (c >= 5) ctl.abort(); },
    });
    const flat = JSON.stringify([
      ...logger.info.mock.calls, ...logger.warn.mock.calls, ...logger.error.mock.calls,
    ]);
    expect(flat).not.toContain("SENSITIVE-PAYLOAD-VALUE");
    expect(flat).not.toContain("PAYLOAD-2");
  });
});

// ===========================================================================
// G. Crash-window semantics (at-least-once)
// ===========================================================================

describe("§M9.4 G — crash-window semantics (at-least-once)", () => {
  it("(G-A) lease committed, process dies before the handler starts → lease expiry → reclaim", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {} });
    await queue.claim("crashed-worker", { batchSize: 1, leaseMs: 30_000 }); // claim, then "die"
    await forceExpireLease(workId);
    const [again] = await queue.claim("healthy-worker", { batchSize: 1 });
    expect(again.workId).toBe(workId);
    expect(again.attempt).toBe(1);
  });

  it("(G-B) handler succeeds, process dies before ACK → work executes again; effect is idempotent", async () => {
    const canary = makeCanaryWorkHandler(dbInstance.sql);
    const { workId } = await queue.enqueue({
      workType: CANARY_WORK_TYPE, payload: { idempotencyKey: "gb-key", note: "g-b" },
    });
    const [c1] = await queue.claim("w1", { batchSize: 1, leaseMs: 30_000, workTypes: [CANARY_WORK_TYPE] });
    await canary(ctxFor(c1)); // side effect committed
    // ... "process dies" — no complete() call ...
    await forceExpireLease(workId);
    const [c2] = await queue.claim("w2", { batchSize: 1, leaseMs: 30_000, workTypes: [CANARY_WORK_TYPE] });
    await canary(ctxFor(c2)); // runs AGAIN (at-least-once)
    await queue.complete(workId, c2.leaseToken, c2.leaseOwner);
    const [row] = await dbInstance.sql<{ n: string }[]>`
      SELECT count(*)::text AS n FROM work_canary_ledger WHERE idempotency_key = 'gb-key'
    `;
    expect(Number(row.n)).toBe(1); // exactly one business effect despite two executions
  });

  it("(G-C) handler fails, process dies before the failure record → lease expiry → replay", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 5 });
    const [c1] = await queue.claim("w1", { batchSize: 1, leaseMs: 30_000 });
    // handler threw, but "process died" before queue.fail() — attempt_count NOT incremented
    await forceExpireLease(workId);
    const [c2] = await queue.claim("w2", { batchSize: 1 });
    expect(c2.workId).toBe(workId);
    expect((await queue.inspect(workId))?.attemptCount).toBe(0);
    expect(c2.attempt).toBe(1);
  });

  it("(G-D) ACK commits, the response is lost → retrying ACK does not corrupt state", async () => {
    const { workId } = await queue.enqueue({ workType: WT, payload: {} });
    const [c] = await queue.claim("w1", { batchSize: 1 });
    await queue.complete(workId, c.leaseToken, c.leaseOwner); // commits; imagine the response is lost
    const retry = await queue.complete(workId, c.leaseToken, c.leaseOwner);
    expect(retry).toEqual({ completed: true, idempotent: true });
    const snap = await queue.inspect(workId);
    expect(snap?.state).toBe("COMPLETED");
    expect(snap?.attemptCount).toBe(0);
  });
});

// ===========================================================================
// H. Durable workflow
// ===========================================================================

describe("§M9.4 H — durable workflow capability", () => {
  it("(H1) create is idempotent on (type, idempotencyKey) — no conflicting duplicate", async () => {
    const a = await store.create({ workflowType: "wf.t", idempotencyKey: "idem-1", initialState: { s: 1 } });
    const b = await store.create({ workflowType: "wf.t", idempotencyKey: "idem-1", initialState: { s: 999 } });
    expect(b.workflowId).toBe(a.workflowId);
    expect(b.deduplicated).toBe(true);
    expect((await store.get(a.workflowId))?.state).toEqual({ s: 1 }); // first write wins
  });

  it("(H2) transition is a compare-and-set on (revision, RUNNING); a moved revision fails closed", async () => {
    const { workflowId } = await store.create({ workflowType: "wf.t", initialState: { step: 0 } });
    const t1 = await store.transition(workflowId, 0, { state: { step: 1 } });
    expect(t1).toEqual({ revision: 1, status: "RUNNING" });
    await expect(store.transition(workflowId, 0, { state: { step: 9 } })).rejects.toBeInstanceOf(WorkflowConflictError);
    expect((await store.get(workflowId))?.state).toEqual({ step: 1 });
  });

  it("(H3) two transitions from the same revision — exactly one wins", async () => {
    const { workflowId } = await store.create({ workflowType: "wf.t", initialState: {} });
    let s1 = store;
    let s2 = store;
    let poolX: postgres.Sql | undefined;
    let poolY: postgres.Sql | undefined;
    if (LIVE()) {
      poolX = postgres(PROGRESS_URL!, { max: 1, prepare: false });
      poolY = postgres(PROGRESS_URL!, { max: 1, prepare: false });
      s1 = new PostgresWorkflowStore(poolX);
      s2 = new PostgresWorkflowStore(poolY);
    }
    try {
      const results = await Promise.allSettled([
        s1.transition(workflowId, 0, { state: { by: "X" } }),
        s2.transition(workflowId, 0, { state: { by: "Y" } }),
      ]);
      const ok = results.filter((r) => r.status === "fulfilled");
      const bad = results.filter((r) => r.status === "rejected");
      expect(ok).toHaveLength(1);
      expect(bad).toHaveLength(1);
      expect((bad[0] as PromiseRejectedResult).reason).toBeInstanceOf(WorkflowConflictError);
      expect((await store.get(workflowId))?.revision).toBe(1);
    } finally {
      await poolX?.end({ timeout: 2 });
      await poolY?.end({ timeout: 2 });
    }
  });

  it("(H4) transition + next-work enqueue is ATOMIC — both commit", async () => {
    const { workflowId } = await store.create({ workflowType: "wf.t", initialState: { step: "A" } });
    const { transition, workIds } = await store.transitionAndEnqueue(
      workflowId, 0, { state: { step: "B" } },
      [{ workType: WT, payload: { for: workflowId }, dedupeKey: `${workflowId}:1` }],
    );
    expect(transition.revision).toBe(1);
    expect(workIds).toHaveLength(1);
    expect((await store.get(workflowId))?.state).toEqual({ step: "B" });
    expect((await queue.inspect(workIds[0]))?.state).toBe("PENDING");
  });

  it("(H5) forced ENQUEUE failure rolls the workflow transition back (neither commits)", async () => {
    // pre-seat a conflicting dedupe key
    await queue.enqueue({ workType: WT, payload: { original: true }, dedupeKey: "clash" });
    const { workflowId } = await store.create({ workflowType: "wf.t", initialState: { step: "A" } });
    const beforeCount = Number((await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM work_queue`)[0].n);

    await expect(
      store.transitionAndEnqueue(workflowId, 0, { state: { step: "B" } }, [
        { workType: WT, payload: { conflicting: true }, dedupeKey: "clash" }, // same key, different payload → fail closed
      ]),
    ).rejects.toBeInstanceOf(WorkStateError);

    expect((await store.get(workflowId))?.revision).toBe(0); // transition rolled back
    expect((await store.get(workflowId))?.state).toEqual({ step: "A" });
    const afterCount = Number((await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM work_queue`)[0].n);
    expect(afterCount).toBe(beforeCount); // no partial enqueue
  });

  it("(H6) forced TRANSITION failure means the next work is never enqueued", async () => {
    const { workflowId } = await store.create({ workflowType: "wf.t", initialState: {} });
    const beforeCount = Number((await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM work_queue`)[0].n);
    await expect(
      store.transitionAndEnqueue(workflowId, 42 /* wrong revision */, {}, [
        { workType: WT, payload: {}, dedupeKey: `${workflowId}:x` },
      ]),
    ).rejects.toBeInstanceOf(WorkflowConflictError);
    const afterCount = Number((await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM work_queue`)[0].n);
    expect(afterCount).toBe(beforeCount);
    expect((await dbInstance.sql`SELECT 1 FROM work_queue WHERE dedupe_key = ${workflowId + ":x"}`).length).toBe(0);
  });

  it("(H7) workflow survives a fresh DB client / process restart — reload from DB, advance, finish", async () => {
    const { workflowId } = await store.create({ workflowType: "wf.t", initialState: { step: 1 } });
    await store.transitionAndEnqueue(workflowId, 0, { state: { step: 2 } }, [
      { workType: WT, payload: { for: workflowId }, dedupeKey: `${workflowId}:s2` },
    ]);

    // "restart" — a brand new client + fresh store/queue instances (zero in-memory state)
    let restartSql = dbInstance.sql;
    let cleanup: (() => Promise<void>) | undefined;
    if (LIVE()) {
      const p = postgres(PROGRESS_URL!, { max: 2, prepare: false });
      restartSql = p;
      cleanup = () => p.end({ timeout: 2 });
    }
    try {
      const store2 = new PostgresWorkflowStore(restartSql);
      const queue2 = new PostgresWorkQueue(restartSql);
      const reloaded = await store2.get(workflowId);
      expect(reloaded).toMatchObject({ revision: 1, status: "RUNNING", state: { step: 2 } });

      // reclaim + finish the enqueued step
      const [claim] = await queue2.claim("post-restart-worker", { batchSize: 5, workTypes: [WT] });
      expect(claim.workId).toBeDefined();
      await queue2.complete(claim.workId, claim.leaseToken, claim.leaseOwner);

      const done = await store2.complete(workflowId, 1, { step: "DONE" });
      expect(done).toEqual({ revision: 2, status: "COMPLETED" });

      // a stale worker holding the old revision can NOT advance the completed workflow
      await expect(store2.transition(workflowId, 1, { state: { step: "stale" } })).rejects.toBeInstanceOf(WorkflowConflictError);

      const final = await store2.get(workflowId);
      expect(final?.status).toBe("COMPLETED");
      expect(final?.finishedAt).not.toBeNull();
    } finally {
      await cleanup?.();
    }
  });

  it("(H8) a completed workflow is never advanced by stale work", async () => {
    const { workflowId } = await store.create({ workflowType: "wf.t", initialState: {} });
    await store.transition(workflowId, 0, { state: { done: false } });
    await store.complete(workflowId, 1);
    await expect(store.transition(workflowId, 1, { state: { hijacked: true } })).rejects.toBeInstanceOf(WorkflowConflictError);
    await expect(store.transition(workflowId, 2, { state: { hijacked: true } })).rejects.toBeInstanceOf(WorkflowConflictError);
    expect((await store.get(workflowId))?.status).toBe("COMPLETED");
  });

  it("(H9) workflow observability reports running / finished counts", async () => {
    await store.create({ workflowType: "wf.t", initialState: {} });
    const c = await store.create({ workflowType: "wf.t", initialState: {} });
    await store.transition(c.workflowId, 0, {});
    await store.complete(c.workflowId, 1);
    const stats = await getWorkflowStats(dbInstance.sql);
    expect(stats.runningCount).toBe(1);
    expect(stats.completedCount).toBe(1);
    expect(stats.oldestRunningAgeSeconds).not.toBeNull();
  });
});

// ===========================================================================
// I. Canary end-to-end (M11 Wave-1 exit gate) + observability + admin
// ===========================================================================

describe("§M9.4 I — canary + observability + admin", () => {
  it("(I1) the canary multi-step workflow runs to COMPLETED across a forced restart", async () => {
    const restart = () => {
      if (!LIVE()) return { store: new PostgresWorkflowStore(dbInstance.sql), queue: new PostgresWorkQueue(dbInstance.sql), sql: dbInstance.sql };
      const p = postgres(PROGRESS_URL!, { max: 2, prepare: false });
      restartConns.push(p);
      return { store: new PostgresWorkflowStore(p), queue: new PostgresWorkQueue(p), sql: p };
    };
    const restartConns: postgres.Sql[] = [];
    try {
      const { workflowId, revision } = await driveCanaryWorkflow(
        { store, queue, sql: dbInstance.sql },
        { restart },
      );
      expect(revision).toBe(3);
      const wf = await store.get(workflowId);
      expect(wf?.status).toBe("COMPLETED");
      expect(wf?.state).toEqual({ step: "DONE" });
      expect(await countCanaryEffects(dbInstance.sql, workflowId)).toBe(2); // step A + step B, once each
    } finally {
      await Promise.allSettled(restartConns.map((p) => p.end({ timeout: 2 })));
    }
  });

  it("(I2) the canary background job is idempotent under redelivery", async () => {
    const canary = makeCanaryWorkHandler(dbInstance.sql);
    const { workId } = await queue.enqueue({
      workType: CANARY_WORK_TYPE, payload: { idempotencyKey: "i2", note: "i2" }, dedupeKey: "i2",
    });
    const [c1] = await queue.claim("w1", { batchSize: 1, leaseMs: 30_000, workTypes: [CANARY_WORK_TYPE] });
    await canary(ctxFor(c1));
    await forceExpireLease(workId);
    const [c2] = await queue.claim("w2", { batchSize: 1, leaseMs: 30_000, workTypes: [CANARY_WORK_TYPE] });
    await canary(ctxFor(c2));
    await canary(ctxFor(c2)); // and a third time for good measure
    await queue.complete(workId, c2.leaseToken, c2.leaseOwner);
    const [row] = await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM work_canary_ledger WHERE idempotency_key = 'i2'`;
    expect(Number(row.n)).toBe(1);
  });

  it("(I3) queue observability + admin facade — stats, DLQ list, explicit redrive", async () => {
    await queue.enqueue({ workType: WT, payload: {}, availableInMs: 60_000 }); // S — scheduled
    await queue.enqueue({ workType: WT, payload: {} }); // L — becomes leased
    await queue.claim("w1", { batchSize: 1 }); // claims L (S is not due)
    const dl = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 1 }); // DL — becomes dead letter
    const c = (await queue.claim("w1", { batchSize: 1 }))[0]; // claims DL (only ready item)
    expect(c.workId).toBe(dl.workId);
    await queue.fail(dl.workId, c.leaseToken, c.leaseOwner, new Error("terminal"));
    await queue.enqueue({ workType: WT, payload: {} }); // R — stays ready

    const admin = createWorkAdmin(queue, dbInstance.sql);
    const stats = await admin.queueStats();
    expect(stats.readyCount).toBe(1);
    expect(stats.scheduledCount).toBe(1);
    expect(stats.leasedCount).toBe(1);
    expect(stats.deadLetterCount).toBe(1);
    expect(stats.oldestReadyAgeSeconds).not.toBeNull();

    const dlq = await admin.listDeadLetters();
    expect(dlq.map((d) => d.workId)).toEqual([dl.workId]);
    const rd = await admin.redrive(dl.workId);
    expect(rd.redriven).toBe(true);
    expect((await admin.inspect(dl.workId))?.state).toBe("PENDING");
  });
});

// ===========================================================================
// J. Boundary / provider-neutrality guards
// ===========================================================================

describe("§M9.4 J — capability boundary + no cross-domain / provider lock-in", () => {
  it("(J1) the work/ module never touches another domain DB or a hosted queue provider", () => {
    const dir = new URL("../work/", import.meta.url);
    const forbiddenEnv =
      /\b(PLANNER_DATABASE_URL|EXAMS_DATABASE_URL|SETTINGS_DATABASE_URL|ANALYTICS_DATABASE_URL|SOCIAL_DATABASE_URL|AI_DATABASE_URL|GAME_DATABASE_URL|EVENT_BACKBONE_DATABASE_URL)\b/;
    const providerImport =
      /\b(@temporalio|temporal-sdk|aws-sdk|@aws-sdk|@google-cloud\/tasks|bullmq|amqplib|kafkajs|@upstash\/|ioredis)\b/i;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".ts")) continue;
      const src = readFileSync(new URL(f, dir), "utf8");
      // env references anywhere are a real cross-domain access risk
      expect(src, `${f} must not reference a foreign domain DB URL`).not.toMatch(forbiddenEnv);
      // provider lock-in is only about actual imports, not prose ("NOT Temporal")
      const importLines = src.split("\n").filter((l) => /^\s*import\b/.test(l) || /\brequire\s*\(/.test(l));
      for (const line of importLines) {
        expect(line, `${f} must not import a hosted queue/workflow provider`).not.toMatch(providerImport);
        expect(line, `${f} must not import a sibling service`).not.toMatch(/["']\.\.\/\.\.\/[a-z-]+-api\//);
        // no import of the M9.3 event pipeline — the two capabilities stay decoupled
        expect(line, `${f} must not import the M9.3 events/ pipeline`).not.toMatch(/["']\.\.\/events\//);
      }
    }
  });

  it("(J2) business code depends on the WorkQueue / WorkflowStore interface, not the concrete adapter", () => {
    const dir = new URL("../work/", import.meta.url);
    const iface = readFileSync(new URL("work-queue.ts", dir), "utf8");
    expect(iface).not.toMatch(/import\s+.*postgres/); // the capability boundary has no DB dependency
    const wfIface = readFileSync(new URL("workflow-store.ts", dir), "utf8");
    expect(wfIface).not.toMatch(/import\s+.*postgres/);
  });

  it("(J3) durable-work schema is Progress-owned in the pilot and carries no cross-domain FK", async () => {
    const fks = await dbInstance.sql<{ constraint_name: string }[]>`
      SELECT constraint_name
      FROM information_schema.table_constraints
      WHERE table_name IN ('work_queue', 'workflow_instance', 'work_canary_ledger') AND constraint_type = 'FOREIGN KEY'
    `;
    expect(fks).toHaveLength(0);
  });
});
