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
  WORK_MAX_ATTEMPTS,
  clampWorkBatch,
  clampLeaseMs,
  clampMaxAttempts,
  clampRetryPolicy,
  computeRetryDelayMs,
  DEFAULT_RETRY_POLICY,
  WorkStateError,
  WorkIdempotencyConflictError,
} from "../work/work-queue.js";
import { PostgresWorkQueue } from "../work/postgres-work-queue.js";
import { PostgresWorkflowStore } from "../work/postgres-workflow-store.js";
import { WorkflowConflictError, WorkflowIdempotencyConflictError } from "../work/workflow-store.js";
import { applyWorkflowSchema } from "../work/work-schema.js";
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

/** A promise + its resolver, for deterministic handler↔test coordination (no arbitrary sleeps). */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Read one item's raw lease columns straight from the DB (attack-state assertions). */
async function leaseRow(workId: string): Promise<{
  state: string;
  lease_owner: string | null;
  lease_token: string | null;
  expired: boolean;
}> {
  const [r] = await dbInstance.sql<
    { state: string; lease_owner: string | null; lease_token: string | null; expired: boolean }[]
  >`
    SELECT state, lease_owner, lease_token::text AS lease_token, (lease_expires_at < now()) AS expired
    FROM work_queue WHERE id = ${workId}::uuid
  `;
  return r;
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
  it("(H1) create idempotency is SEMANTIC — same version + same state dedupes; a divergent version / state fails closed", async () => {
    const a = await store.create({ workflowType: "wf.t", idempotencyKey: "idem-1", initialState: { s: 1, t: 2 } });
    // same key + same version + JSONB-equivalent state (key order irrelevant) → same instance
    const b = await store.create({ workflowType: "wf.t", idempotencyKey: "idem-1", initialState: { t: 2, s: 1 } });
    expect(b.workflowId).toBe(a.workflowId);
    expect(b.deduplicated).toBe(true);
    // same key, DIFFERENT initial state → fail closed
    await expect(
      store.create({ workflowType: "wf.t", idempotencyKey: "idem-1", initialState: { s: 999 } }),
    ).rejects.toBeInstanceOf(WorkflowConflictError);
    // same key, DIFFERENT workflow version → fail closed
    await expect(
      store.create({ workflowType: "wf.t", idempotencyKey: "idem-1", workflowVersion: "2", initialState: { s: 1, t: 2 } }),
    ).rejects.toBeInstanceOf(WorkflowConflictError);
    expect((await store.get(a.workflowId))?.state).toEqual({ s: 1, t: 2 }); // unchanged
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

// ===========================================================================
// K. R1 — LEASE EXPIRY IS AN AUTHORITY FENCE (real PostgreSQL)
// An already-expired lease generation can NEVER renew / complete / fail an item,
// even before another worker reclaims it. Database time is authoritative.
// ===========================================================================

describe("§M9.4 K — R1 expired-lease authority fence (real PostgreSQL)", () => {
  async function leasedItem(leaseMs = 30_000): Promise<{ workId: string; token: string; owner: string }> {
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 5 });
    const claims = await queue.claim("wA", { batchSize: 50, leaseMs });
    const c = claims.find((x) => x.workId === workId);
    if (!c) throw new Error("leasedItem: enqueued item was not claimed");
    return { workId, token: c.leaseToken, owner: c.leaseOwner };
  }

  it("(K1) expired lease → renewLease BEFORE any reclaim is rejected (not resurrected)", async () => {
    if (skipUnlessLive("R1 lease-fence matrix")) return;
    const l = await leasedItem();
    await forceExpireLease(l.workId);
    expect((await leaseRow(l.workId)).expired).toBe(true); // proven expired before the attack
    await expect(queue.renewLease(l.workId, l.token, l.owner)).rejects.toBeInstanceOf(WorkStateError);
    expect((await leaseRow(l.workId)).expired).toBe(true); // still expired — NOT resurrected
  });

  it("(K2) expired lease → complete BEFORE any reclaim is rejected", async () => {
    if (skipUnlessLive("R1 lease-fence matrix")) return;
    const l = await leasedItem();
    await forceExpireLease(l.workId);
    await expect(queue.complete(l.workId, l.token, l.owner)).rejects.toBeInstanceOf(WorkStateError);
    expect((await queue.inspect(l.workId))?.state).toBe("LEASED"); // not completed
  });

  it("(K3) expired lease → fail BEFORE any reclaim is rejected — no attempt++, no retry, no DLQ", async () => {
    if (skipUnlessLive("R1 lease-fence matrix")) return;
    const l = await leasedItem();
    await forceExpireLease(l.workId);
    await expect(queue.fail(l.workId, l.token, l.owner, new Error("x"))).rejects.toBeInstanceOf(WorkStateError);
    const snap = await queue.inspect(l.workId);
    expect(snap?.attemptCount).toBe(0);
    expect(snap?.state).toBe("LEASED");
    expect(snap?.lastError).toBeNull();
  });

  it("(K4/K5/K6) A expired → B reclaims → A renew / fail / complete all rejected", async () => {
    if (skipUnlessLive("R1 lease-fence matrix")) return;
    const l = await leasedItem();
    await forceExpireLease(l.workId);
    const other = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const qB = new PostgresWorkQueue(other);
      const [b] = await qB.claim("wB-conn", { batchSize: 1, leaseMs: 30_000 });
      expect(b.workId).toBe(l.workId);
      await expect(queue.renewLease(l.workId, l.token, l.owner)).rejects.toBeInstanceOf(WorkStateError); // K4
      await expect(queue.fail(l.workId, l.token, l.owner, new Error("x"))).rejects.toBeInstanceOf(WorkStateError); // K5
      await expect(queue.complete(l.workId, l.token, l.owner)).rejects.toBeInstanceOf(WorkStateError); // K6
      // B (the current unexpired holder) still works
      await expect(qB.complete(l.workId, b.leaseToken, b.leaseOwner)).resolves.toMatchObject({ completed: true });
    } finally {
      await other.end({ timeout: 2 });
    }
  });

  it("(K7) B completes → a stale A duplicate complete is rejected (NOT a false idempotent success)", async () => {
    if (skipUnlessLive("R1 lease-fence matrix")) return;
    const l = await leasedItem();
    await forceExpireLease(l.workId);
    const other = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const qB = new PostgresWorkQueue(other);
      const [b] = await qB.claim("wB-conn", { batchSize: 1, leaseMs: 30_000 });
      await qB.complete(l.workId, b.leaseToken, b.leaseOwner); // B completes it
      // stale A now retries its own complete — it must FAIL CLOSED, not get idempotent:true
      const err = await queue.complete(l.workId, l.token, l.owner).catch((e) => e);
      expect(err).toBeInstanceOf(WorkStateError);
      expect(String(err.message)).toMatch(/DIFFERENT lease generation|stale/i);
    } finally {
      await other.end({ timeout: 2 });
    }
  });

  it("(K8) B completes → B retries the SAME ACK after a lost response → idempotent success", async () => {
    if (skipUnlessLive("R1 lease-fence matrix")) return;
    const { workId } = await queue.enqueue({ workType: WT, payload: {} });
    const [c] = await queue.claim("wB", { batchSize: 1, leaseMs: 30_000 });
    expect(await queue.complete(workId, c.leaseToken, c.leaseOwner)).toEqual({ completed: true, idempotent: false });
    expect(await queue.complete(workId, c.leaseToken, c.leaseOwner)).toEqual({ completed: true, idempotent: true });
  });

  it("(K9) same textual leaseOwner reused with a different leaseToken → stale token rejected", async () => {
    if (skipUnlessLive("R1 lease-fence matrix")) return;
    const { workId } = await queue.enqueue({ workType: WT, payload: {} });
    const [a] = await queue.claim("reused-name", { batchSize: 1, leaseMs: 30_000 });
    await forceExpireLease(workId);
    const [b] = await queue.claim("reused-name", { batchSize: 1, leaseMs: 30_000 });
    expect(b.leaseToken).not.toBe(a.leaseToken);
    await expect(queue.complete(workId, a.leaseToken, "reused-name")).rejects.toBeInstanceOf(WorkStateError);
    await expect(queue.fail(workId, a.leaseToken, "reused-name", new Error("x"))).rejects.toBeInstanceOf(WorkStateError);
    await expect(queue.renewLease(workId, a.leaseToken, "reused-name")).rejects.toBeInstanceOf(WorkStateError);
    await expect(queue.complete(workId, b.leaseToken, "reused-name")).resolves.toMatchObject({ completed: true });
  });

  it("(K10/K11/K12) a VALID unexpired lease renews / completes / fails normally", async () => {
    if (skipUnlessLive("R1 lease-fence matrix")) return;
    // K10 renew
    let l = await leasedItem(5_000);
    const renewed = await queue.renewLease(l.workId, l.token, l.owner, 60_000);
    expect(new Date(renewed.leaseExpiresAt).getTime()).toBeGreaterThan(Date.now() + 30_000);
    // K12 fail
    l = await leasedItem(30_000);
    const fr = await queue.fail(l.workId, l.token, l.owner, new Error("boom"), { retryDelayMs: 0 });
    expect(fr.outcome).toBe("RETRY_WAIT");
    // K11 complete
    l = await leasedItem(30_000);
    expect(await queue.complete(l.workId, l.token, l.owner)).toEqual({ completed: true, idempotent: false });
  });
});

// ===========================================================================
// L. R2 — BATCH CLAIM + SEQUENTIAL HANDLER CANNOT START STALE WORK (real PG)
// ===========================================================================

describe("§M9.4 L — R2 pre-handler lease preflight (real PostgreSQL)", () => {
  it("(L1) mechanical audit — the runner validates the lease BEFORE the handler, synchronously", () => {
    const src = readFileSync(new URL("../work/work-runner.ts", import.meta.url), "utf8");
    const runOneBody = src.slice(src.indexOf("async function runOne("));
    const preflightAt = runOneBody.indexOf("queue.renewLease(claim.workId, claim.leaseToken, claim.leaseOwner");
    const heartbeatAt = runOneBody.indexOf("setInterval(");
    const handlerAt = runOneBody.indexOf("await handler({");
    expect(preflightAt).toBeGreaterThan(0);
    expect(preflightAt).toBeLessThan(heartbeatAt); // preflight BEFORE the heartbeat is installed
    expect(preflightAt).toBeLessThan(handlerAt); // preflight BEFORE the handler runs
    // nothing is scheduled on a timer or handed to the handler BEFORE the preflight
    expect(runOneBody.slice(0, preflightAt)).not.toMatch(/setInterval\s*\(|await handler\(/);
    // and the preflight itself is directly awaited (not deferred inside a callback)
    expect(runOneBody.slice(Math.max(0, preflightAt - 12), preflightAt + 20)).toMatch(/await\s+queue\.renewLease/);
  });

  async function batchStaleScenario(withReclaim: boolean): Promise<{
    bHandlerCalls: number;
    bOwnerAfter: string | null;
    bStateAfter: string;
    bId: string;
  }> {
    let bHandlerCalls = 0;
    let aStarted = 0;
    const gate = deferred();
    const handlers = new Map<string, WorkHandler>([
      [WT, async ({ payload }) => {
        if (payload.role === "A") { aStarted += 1; await Promise.race([gate.promise, new Promise((r) => setTimeout(r, 4_000))]); return; }
        bHandlerCalls += 1; // role B — MUST NOT be reached from runner A
      }],
    ]);
    const a = await queue.enqueue({ workType: WT, payload: { role: "A" } });
    const b = await queue.enqueue({ workType: WT, payload: { role: "B" } });
    // deterministic ordering: A is claimed first (it sits at the front of the batch)
    await dbInstance.sql`UPDATE work_queue SET available_at = now() - interval '5 seconds' WHERE id = ${a.workId}::uuid`;

    const ctl = new AbortController();
    // abort after the FIRST poll cycle: the runner processes the [A, B] batch
    // exactly once — B's ORIGINAL stale claim gets its preflight, and the runner
    // never loops back to legitimately RE-CLAIM the (now expired) B.
    const loop = runWorkerLoop(queue, handlers, {
      signal: ctl.signal, leaseOwner: "runnerA", batchSize: 5, leaseMs: 1_000, heartbeatMs: 300,
      idleSleepMs: 20, onCycle: () => ctl.abort(),
    });

    // wait (deterministically) until A's handler is running and B is waiting in runner A's local batch
    while (aStarted < 1) await new Promise((r) => setTimeout(r, 10));
    // B's ORIGINAL lease expires while it waits (leaseMs 1000; force it deterministically)
    await forceExpireLease(b.workId);
    expect((await leaseRow(b.workId)).expired).toBe(true);

    let other: postgres.Sql | undefined;
    if (withReclaim) {
      other = postgres(PROGRESS_URL!, { max: 1, prepare: false });
      const qThief = new PostgresWorkQueue(other);
      const [reclaimed] = await qThief.claim("workerB", { batchSize: 5, leaseMs: 30_000 });
      expect(reclaimed.workId).toBe(b.workId);
      // (L-C) the thief's own B handler may run normally
      await qThief.complete(reclaimed.workId, reclaimed.leaseToken, reclaimed.leaseOwner);
    }

    gate.resolve(); // let A finish → runner A now reaches its stale local B claim
    await loop;
    if (other) await other.end({ timeout: 2 });

    const row = await leaseRow(b.workId);
    return { bHandlerCalls, bOwnerAfter: row.lease_owner, bStateAfter: row.state, bId: b.workId };
  }

  it("(L-A) B expires while waiting, NO reclaim → runner A's preflight fails → B handler NEVER called, lease NOT resurrected", async () => {
    if (skipUnlessLive("R2 batch stale-execution matrix")) return;
    const r = await batchStaleScenario(false);
    expect(r.bHandlerCalls).toBe(0); // R2E — handler never started
    expect((await leaseRow(r.bId)).expired).toBe(true); // preflight did NOT extend it
    expect(["LEASED"]).toContain(r.bStateAfter); // still the old (expired) lease row — reclaimable later
    // and a fresh claim can still pick B up
    const [again] = await queue.claim("later", { batchSize: 5 });
    expect(again.workId).toBe(r.bId);
  });

  it("(L-B/C/D) B expired + reclaimed by another worker → runner A's B handler NEVER called; no stale ACK/fail/renew", async () => {
    if (skipUnlessLive("R2 batch stale-execution matrix")) return;
    const r = await batchStaleScenario(true);
    expect(r.bHandlerCalls).toBe(0); // R2D — handler never started by runner A
    expect(r.bStateAfter).toBe("COMPLETED"); // the THIEF completed it (L-C)
    expect(r.bOwnerAfter).toBe("workerB"); // runner A never touched it (L-D)
  });

  it("(L-E) a healthy SHORT batch still processes every item normally", async () => {
    if (skipUnlessLive("R2 batch stale-execution matrix")) return;
    const ids: string[] = [];
    for (const n of [1, 2, 3]) ids.push((await queue.enqueue({ workType: WT, payload: { n } })).workId);
    const seen: number[] = [];
    const handlers = new Map<string, WorkHandler>([[WT, async ({ payload }) => { seen.push(Number(payload.n)); }]]);
    const ctl = new AbortController();
    await runWorkerLoop(queue, handlers, {
      signal: ctl.signal, leaseOwner: "healthy", batchSize: 5, leaseMs: 30_000, heartbeatMs: 5_000,
      idleSleepMs: 15, onCycle: (s) => { if (s.claimed === 0) ctl.abort(); },
    });
    expect(seen.sort()).toEqual([1, 2, 3]);
    for (const id of ids) expect((await queue.inspect(id))?.state).toBe("COMPLETED");
  });
});

// ===========================================================================
// M. R3 — QUEUE DEDUPE HONORS workVersion + payload SEMANTICS
// ===========================================================================

describe("§M9.4 M — R3 queue idempotency (version + payload semantics)", () => {
  it("(M1) same key + same version + JSONB-equivalent payload → same id / deduplicated", async () => {
    const a = await queue.enqueue({ workType: WT, payload: { x: 1, y: [2, 3] }, dedupeKey: "m1", workVersion: "1" });
    const b = await queue.enqueue({ workType: WT, payload: { y: [2, 3], x: 1 }, dedupeKey: "m1", workVersion: "1" });
    expect(b).toEqual({ workId: a.workId, deduplicated: true });
  });

  it("(M2) same key + conflicting payload → WorkIdempotencyConflictError (payload)", async () => {
    const a = await queue.enqueue({ workType: WT, payload: { x: 1 }, dedupeKey: "m2" });
    const err = await queue.enqueue({ workType: WT, payload: { x: 2 }, dedupeKey: "m2" }).catch((e) => e);
    expect(err).toBeInstanceOf(WorkIdempotencyConflictError);
    expect(err).toBeInstanceOf(WorkStateError); // subclass — existing guards still catch it
    expect(err.conflictField).toBe("payload");
    expect(err.detail?.workId).toBe(a.workId);
  });

  it("(M3) same key + conflicting workVersion (identical payload) → WorkIdempotencyConflictError (workVersion)", async () => {
    await queue.enqueue({ workType: WT, payload: { x: 1 }, dedupeKey: "m3", workVersion: "1" });
    const err = await queue
      .enqueue({ workType: WT, payload: { x: 1 }, dedupeKey: "m3", workVersion: "2" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(WorkIdempotencyConflictError);
    expect(err.conflictField).toBe("workVersion");
  });

  it("(M4) two REAL connections, SAME semantics concurrently → one physical row / same id", async () => {
    if (skipUnlessLive("R3 concurrent idempotency")) return;
    const p1 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    const p2 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const q1 = new PostgresWorkQueue(p1);
      const q2 = new PostgresWorkQueue(p2);
      const [r1, r2] = await Promise.all([
        q1.enqueue({ workType: WT, payload: { k: 1 }, dedupeKey: "m4" }),
        q2.enqueue({ workType: WT, payload: { k: 1 }, dedupeKey: "m4" }),
      ]);
      expect(r1.workId).toBe(r2.workId);
      const [row] = await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM work_queue WHERE dedupe_key = 'm4'`;
      expect(Number(row.n)).toBe(1);
    } finally {
      await p1.end({ timeout: 2 });
      await p2.end({ timeout: 2 });
    }
  });

  it("(M5) two REAL connections, CONFLICTING semantics concurrently → one winner row / the other fails closed", async () => {
    if (skipUnlessLive("R3 concurrent idempotency conflict")) return;
    const p1 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    const p2 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const q1 = new PostgresWorkQueue(p1);
      const q2 = new PostgresWorkQueue(p2);
      const results = await Promise.allSettled([
        q1.enqueue({ workType: WT, payload: { v: "A" }, dedupeKey: "m5" }),
        q2.enqueue({ workType: WT, payload: { v: "B" }, dedupeKey: "m5" }),
      ]);
      const ok = results.filter((r) => r.status === "fulfilled");
      const bad = results.filter((r) => r.status === "rejected");
      expect(ok).toHaveLength(1);
      expect(bad).toHaveLength(1);
      expect((bad[0] as PromiseRejectedResult).reason).toBeInstanceOf(WorkIdempotencyConflictError);
      const [row] = await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM work_queue WHERE dedupe_key = 'm5'`;
      expect(Number(row.n)).toBe(1);
    } finally {
      await p1.end({ timeout: 2 });
      await p2.end({ timeout: 2 });
    }
  });

  it("(M6) the narrow race path also validates semantics — never a blind deduplicated:true", () => {
    const src = readFileSync(new URL("../work/postgres-work-queue.ts", import.meta.url), "utf8");
    const enqueueBody = src.slice(src.indexOf("async enqueue("), src.indexOf("private async lookupDedupe("));
    // no `return { ... deduplicated: true }` that isn't preceded by assertDedupeEquivalent
    expect(enqueueBody).toMatch(/assertDedupeEquivalent\(existing, workType, workVersion\);\s*\n\s*return \{ workId: existing\.id, deduplicated: true \}/);
    expect(enqueueBody).not.toMatch(/SELECT id FROM work_queue[\s\S]*?deduplicated: true/); // no blind id-only lookup
  });
});

// ===========================================================================
// N. R4 — WORKFLOW CREATE IDEMPOTENCY HONORS version + initial state SEMANTICS
// ===========================================================================

describe("§M9.4 N — R4 workflow idempotency (version + state semantics)", () => {
  it("(N1) same key + same version + JSONB-equivalent initial state → same id / deduplicated", async () => {
    const a = await store.create({ workflowType: "wf.n", idempotencyKey: "n1", initialState: { a: 1, b: 2 } });
    const b = await store.create({ workflowType: "wf.n", idempotencyKey: "n1", initialState: { b: 2, a: 1 } });
    expect(b).toEqual({ workflowId: a.workflowId, deduplicated: true });
  });

  it("(N2) same key + conflicting initial state → WorkflowIdempotencyConflictError (initialState)", async () => {
    await store.create({ workflowType: "wf.n", idempotencyKey: "n2", initialState: { a: 1 } });
    const err = await store
      .create({ workflowType: "wf.n", idempotencyKey: "n2", initialState: { a: 2 } })
      .catch((e) => e);
    expect(err).toBeInstanceOf(WorkflowIdempotencyConflictError);
    expect(err).toBeInstanceOf(WorkflowConflictError); // subclass
    expect(err.conflictField).toBe("initialState");
  });

  it("(N3) same key + conflicting workflowVersion (identical state) → WorkflowIdempotencyConflictError (workflowVersion)", async () => {
    await store.create({ workflowType: "wf.n", idempotencyKey: "n3", workflowVersion: "1", initialState: { a: 1 } });
    const err = await store
      .create({ workflowType: "wf.n", idempotencyKey: "n3", workflowVersion: "2", initialState: { a: 1 } })
      .catch((e) => e);
    expect(err).toBeInstanceOf(WorkflowIdempotencyConflictError);
    expect(err.conflictField).toBe("workflowVersion");
  });

  it("(N4) two REAL connections, SAME semantics concurrently → one instance / same id", async () => {
    if (skipUnlessLive("R4 concurrent workflow idempotency")) return;
    const p1 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    const p2 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const s1 = new PostgresWorkflowStore(p1);
      const s2 = new PostgresWorkflowStore(p2);
      const [r1, r2] = await Promise.all([
        s1.create({ workflowType: "wf.n", idempotencyKey: "n4", initialState: { s: 0 } }),
        s2.create({ workflowType: "wf.n", idempotencyKey: "n4", initialState: { s: 0 } }),
      ]);
      expect(r1.workflowId).toBe(r2.workflowId);
      const [row] = await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM workflow_instance WHERE idempotency_key = 'n4'`;
      expect(Number(row.n)).toBe(1);
    } finally {
      await p1.end({ timeout: 2 });
      await p2.end({ timeout: 2 });
    }
  });

  it("(N5) two REAL connections, CONFLICTING semantics concurrently → one winner / the other fails closed", async () => {
    if (skipUnlessLive("R4 concurrent workflow idempotency conflict")) return;
    const p1 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    const p2 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const s1 = new PostgresWorkflowStore(p1);
      const s2 = new PostgresWorkflowStore(p2);
      const results = await Promise.allSettled([
        s1.create({ workflowType: "wf.n", idempotencyKey: "n5", initialState: { who: "1" } }),
        s2.create({ workflowType: "wf.n", idempotencyKey: "n5", initialState: { who: "2" } }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const bad = results.filter((r) => r.status === "rejected");
      expect(bad).toHaveLength(1);
      expect((bad[0] as PromiseRejectedResult).reason).toBeInstanceOf(WorkflowIdempotencyConflictError);
      const [row] = await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM workflow_instance WHERE idempotency_key = 'n5'`;
      expect(Number(row.n)).toBe(1);
    } finally {
      await p1.end({ timeout: 2 });
      await p2.end({ timeout: 2 });
    }
  });

  it("(N6) the workflow race path also validates semantics — never a blind deduplicated:true", () => {
    const src = readFileSync(new URL("../work/postgres-workflow-store.ts", import.meta.url), "utf8");
    const createBody = src.slice(src.indexOf("async create("), src.indexOf("private async lookupIdempotent("));
    expect(createBody).not.toMatch(/SELECT id FROM workflow_instance[\s\S]*?deduplicated: true/);
    expect(createBody).toMatch(/lookupIdempotent/);
  });
});

// ===========================================================================
// Q. FINDING-M94-08 — workflow CREATE idempotency survives state evolution
// Create-equivalence must compare the IMMUTABLE creation intent (initial_state +
// workflow_version), NEVER the mutable execution `state` that transitions advance.
// ===========================================================================

describe("§M9.4 Q — FINDING-M94-08: mutable-state idempotency drift", () => {
  /** Raw creation-provenance view of a workflow row (attack-state assertions). */
  async function intentRow(workflowId: string): Promise<{
    state: Record<string, unknown>;
    initial_state: Record<string, unknown> | null;
    revision: number;
    status: string;
  }> {
    const [r] = await dbInstance.sql<
      { state: unknown; initial_state: unknown; revision: number; status: string }[]
    >`SELECT state, initial_state, revision, status FROM workflow_instance WHERE id = ${workflowId}::uuid`;
    const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
    return {
      state: parse(r.state) as Record<string, unknown>,
      initial_state: r.initial_state === null ? null : (parse(r.initial_state) as Record<string, unknown>),
      revision: Number(r.revision),
      status: String(r.status),
    };
  }

  it("(Q1) a new create atomically persists BOTH mutable state AND immutable initial_state", async () => {
    const { workflowId } = await store.create({
      workflowType: "wf.q",
      idempotencyKey: "q1",
      initialState: { step: 0, cfg: { a: 1 } },
    });
    const row = await intentRow(workflowId);
    expect(row.state).toEqual({ step: 0, cfg: { a: 1 } });
    expect(row.initial_state).toEqual({ step: 0, cfg: { a: 1 } }); // creation provenance recorded in the SAME insert
  });

  it("(Q2) response-loss retry AFTER a revision advance → same id, deduplicated (the FINDING)", async () => {
    const a = await store.create({ workflowType: "wf.q", idempotencyKey: "q2", initialState: { step: 0 } });
    // the workflow legitimately runs: state advances to { step: 1 }
    await store.transition(a.workflowId, 0, { state: { step: 1 } });
    expect((await intentRow(a.workflowId)).state).toEqual({ step: 1 });

    // the ORIGINAL caller retries the EXACT SAME create (its first response was lost)
    const b = await store.create({ workflowType: "wf.q", idempotencyKey: "q2", initialState: { step: 0 } });
    expect(b).toEqual({ workflowId: a.workflowId, deduplicated: true });

    // immutable creation intent unchanged; mutable state still current
    const row = await intentRow(a.workflowId);
    expect(row.initial_state).toEqual({ step: 0 });
    expect(row.state).toEqual({ step: 1 });
    expect(row.revision).toBe(1);
  });

  it("(Q3) response-loss retry AFTER completion → same id, deduplicated", async () => {
    const a = await store.create({ workflowType: "wf.q", idempotencyKey: "q3", initialState: { step: 0 } });
    await store.transition(a.workflowId, 0, { state: { step: 9 } });
    await store.complete(a.workflowId, 1, { step: "DONE" });
    expect((await intentRow(a.workflowId)).status).toBe("COMPLETED");

    const b = await store.create({ workflowType: "wf.q", idempotencyKey: "q3", initialState: { step: 0 } });
    expect(b).toEqual({ workflowId: a.workflowId, deduplicated: true }); // terminal status does not invalidate creation idempotency
  });

  it("(Q4) CURRENT-STATE ALIAS ATTACK — create using the workflow's evolved state as initialState fails closed", async () => {
    const a = await store.create({ workflowType: "wf.q", idempotencyKey: "q4", initialState: { step: 0 } });
    await store.transition(a.workflowId, 0, { state: { step: 1 } }); // current state is now { step: 1 }

    // a create claiming initialState { step: 1 } is NOT the original creation intent
    const err = await store
      .create({ workflowType: "wf.q", idempotencyKey: "q4", initialState: { step: 1 } })
      .catch((e) => e);
    expect(err).toBeInstanceOf(WorkflowIdempotencyConflictError);
    expect(err.conflictField).toBe("initialState"); // compared to immutable intent { step: 0 }, not current state
  });

  it("(Q5) VERSION CONFLICT after progress — same key, same original initial state, different version → fail closed", async () => {
    const a = await store.create({ workflowType: "wf.q", idempotencyKey: "q5", workflowVersion: "1", initialState: { s: 0 } });
    await store.transition(a.workflowId, 0, { state: { s: 42 } });
    const err = await store
      .create({ workflowType: "wf.q", idempotencyKey: "q5", workflowVersion: "2", initialState: { s: 0 } })
      .catch((e) => e);
    expect(err).toBeInstanceOf(WorkflowIdempotencyConflictError);
    expect(err.conflictField).toBe("workflowVersion");
  });

  it("(Q6) LEGACY / UNVERIFIABLE row — no immutable creation intent → colliding create fails closed, row NOT mutated", async () => {
    // simulate a pre-FINDING-M94-08 row: idempotency key + version + current state, NO initial_state
    await dbInstance.sql`
      INSERT INTO workflow_instance (workflow_type, workflow_version, state, revision, idempotency_key)
      VALUES ('wf.q', '1', ${dbInstance.sql.json({ step: 7 })}::jsonb, 3, 'q6-legacy')
    `;
    const [legacy] = await dbInstance.sql<{ id: string }[]>`
      SELECT id FROM workflow_instance WHERE workflow_type = 'wf.q' AND idempotency_key = 'q6-legacy'
    `;

    // any create retry that collides on the key must FAIL CLOSED (cannot prove equivalence)
    for (const requested of [{ step: 0 }, { step: 7 }, {}]) {
      const err = await store
        .create({ workflowType: "wf.q", idempotencyKey: "q6-legacy", initialState: requested })
        .catch((e) => e);
      expect(err, JSON.stringify(requested)).toBeInstanceOf(WorkflowIdempotencyConflictError);
      expect(err.conflictField).toBe("unverifiableCreationIntent");
      expect(err.detail?.workflowId).toBe(String(legacy.id));
    }

    // the legacy row's provenance was NOT fabricated and its state NOT touched
    const row = await intentRow(String(legacy.id));
    expect(row.initial_state).toBeNull(); // still unknown — never backfilled from `state`
    expect(row.state).toEqual({ step: 7 });
    expect(row.revision).toBe(3);
  });

  it("(Q7) concurrent create with CONFLICTING workflowVersion → one physical winner, the other fails closed (real PG)", async () => {
    if (skipUnlessLive("R15-C concurrent version-conflict create")) return;
    const p1 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    const p2 = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      const s1 = new PostgresWorkflowStore(p1);
      const s2 = new PostgresWorkflowStore(p2);
      const results = await Promise.allSettled([
        s1.create({ workflowType: "wf.q", idempotencyKey: "q7", workflowVersion: "1", initialState: { s: 0 } }),
        s2.create({ workflowType: "wf.q", idempotencyKey: "q7", workflowVersion: "2", initialState: { s: 0 } }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const bad = results.filter((r) => r.status === "rejected");
      expect(bad).toHaveLength(1);
      expect((bad[0] as PromiseRejectedResult).reason).toBeInstanceOf(WorkflowIdempotencyConflictError);
      const [row] = await dbInstance.sql<{ n: string }[]>`SELECT count(*)::text n FROM workflow_instance WHERE idempotency_key = 'q7'`;
      expect(Number(row.n)).toBe(1);
    } finally {
      await p1.end({ timeout: 2 });
      await p2.end({ timeout: 2 });
    }
  });

  it("(Q8) restart nonregression — reload a progressed workflow: current state is current, creation intent is original", async () => {
    const a = await store.create({ workflowType: "wf.q", idempotencyKey: "q8", initialState: { step: 0 } });
    await store.transitionAndEnqueue(a.workflowId, 0, { state: { step: 1 } }, [
      { workType: WT, payload: { for: a.workflowId }, dedupeKey: `${a.workflowId}:q8` },
    ]);

    let restartSql = dbInstance.sql;
    let cleanup: (() => Promise<void>) | undefined;
    if (LIVE()) {
      const p = postgres(PROGRESS_URL!, { max: 2, prepare: false });
      restartSql = p;
      cleanup = () => p.end({ timeout: 2 });
    }
    try {
      const store2 = new PostgresWorkflowStore(restartSql);
      const reloaded = await store2.get(a.workflowId);
      expect(reloaded).toMatchObject({ revision: 1, status: "RUNNING", state: { step: 1 } });
      // the retry of the ORIGINAL create still dedupes after restart
      const b = await store2.create({ workflowType: "wf.q", idempotencyKey: "q8", initialState: { step: 0 } });
      expect(b).toEqual({ workflowId: a.workflowId, deduplicated: true });
      // and can still be advanced
      const done = await store2.complete(a.workflowId, 1, { step: "DONE" });
      expect(done).toEqual({ revision: 2, status: "COMPLETED" });
    } finally {
      await cleanup?.();
    }
  });

  it("(Q9) migration is additive + idempotent — repeat, and an existing schema missing initial_state", async () => {
    if (skipUnlessLive("additive migration on real PG")) return;
    const p = postgres(PROGRESS_URL!, { max: 1, prepare: false });
    try {
      // repeat the real migration DDL — must not error
      await applyWorkflowSchema(p);
      await applyWorkflowSchema(p);
      // simulate a schema that predates the column, then migrate it forward
      await p.unsafe(`CREATE TABLE _q9_wf (id uuid primary key default gen_random_uuid(), workflow_type text, workflow_version text default '1', state jsonb default '{}'::jsonb, idempotency_key text)`);
      await p.unsafe(`INSERT INTO _q9_wf (workflow_type, state, idempotency_key) VALUES ('x', '{"n":1}'::jsonb, 'k')`);
      await p.unsafe(`ALTER TABLE _q9_wf ADD COLUMN IF NOT EXISTS initial_state JSONB`);
      await p.unsafe(`ALTER TABLE _q9_wf ADD COLUMN IF NOT EXISTS initial_state JSONB`); // idempotent
      const [row] = await p<{ initial_state: unknown }[]>`SELECT initial_state FROM _q9_wf WHERE idempotency_key = 'k'`;
      expect(row.initial_state).toBeNull(); // legacy row: provenance unknown, not fabricated
      await p.unsafe(`DROP TABLE IF EXISTS _q9_wf`);
      // the real table has the column + its size constraint
      const [col] = await p<{ n: string }[]>`
        SELECT count(*)::text n FROM information_schema.columns
        WHERE table_name = 'workflow_instance' AND column_name = 'initial_state'
      `;
      expect(Number(col.n)).toBe(1);
      const [chk] = await p<{ n: string }[]>`
        SELECT count(*)::text n FROM information_schema.table_constraints
        WHERE table_name = 'workflow_instance' AND constraint_name = 'workflow_instance_initial_state_size_chk'
      `;
      expect(Number(chk.n)).toBe(1);
    } finally {
      await p.end({ timeout: 2 });
    }
  });

  it("(Q10) mechanical — lookupIdempotent compares initial_state, and NO transition UPDATE touches initial_state", () => {
    const src = readFileSync(new URL("../work/postgres-workflow-store.ts", import.meta.url), "utf8");
    const lookupBody = src.slice(src.indexOf("private async lookupIdempotent("), src.indexOf("async get("));
    expect(lookupBody).toMatch(/initial_state\s+IS NOT NULL AND initial_state = /); // equivalence on the IMMUTABLE column
    expect(lookupBody).not.toMatch(/\bstate\s*=\s*\$\{jsonb/); // never compares the mutable `state` for create-equivalence
    // every UPDATE of workflow_instance changes only mutable execution fields
    const updateBlocks = src.match(/UPDATE workflow_instance[\s\S]*?RETURNING/g) ?? [];
    expect(updateBlocks.length).toBeGreaterThan(0);
    for (const b of updateBlocks) expect(b).not.toMatch(/\binitial_state\b/);
  });
});

// ===========================================================================
// O. R5 — the ACTUAL Progress pilot worker config has a durable unknown-type path
// ===========================================================================

describe("§M9.4 O — R5 unknown work type in the real pilot worker config", () => {
  it("(O1) production-equivalent worker (canary handler + catchUnknownWork) drives an unknown type to DEAD_LETTER", async () => {
    // EXACTLY how work-index.ts configures the pilot: only the canary handler is
    // registered, and catchUnknownWork is on because Progress is the sole worker.
    const handlers = new Map<string, WorkHandler>([[CANARY_WORK_TYPE, makeCanaryWorkHandler(dbInstance.sql)]]);
    const good = await queue.enqueue({ workType: CANARY_WORK_TYPE, payload: { idempotencyKey: "o1", note: "ok" } });
    const unknown = await queue.enqueue({ workType: "progress.work.NOT_A_REAL_TYPE", payload: {}, maxAttempts: 1 });

    const ctl = new AbortController();
    let empties = 0;
    await runWorkerLoop(queue, handlers, {
      signal: ctl.signal, leaseOwner: "pilot", catchUnknownWork: true,
      idleSleepMs: 8, failureSleepMs: 8,
      onCycle: (s) => { if (s.claimed === 0) { empties += 1; if (empties >= 3) ctl.abort(); } },
    });

    expect((await queue.inspect(good.workId))?.state).toBe("COMPLETED"); // registered type still flows
    const u = await queue.inspect(unknown.workId);
    expect(u?.state).toBe("DEAD_LETTER"); // unknown type reached the durable DLQ path — NOT stuck PENDING
    expect(u?.lastError).toContain("no handler registered");
  });

  it("(O2) WITHOUT catchUnknownWork a registered-types-only worker leaves the unknown type PENDING (multi-worker-group safety)", async () => {
    const handlers = new Map<string, WorkHandler>([[CANARY_WORK_TYPE, makeCanaryWorkHandler(dbInstance.sql)]]);
    const unknown = await queue.enqueue({ workType: "some.other.group.work", payload: {}, maxAttempts: 1 });
    const ctl = new AbortController();
    let empties = 0;
    await runWorkerLoop(queue, handlers, {
      signal: ctl.signal, leaseOwner: "group-A", idleSleepMs: 8,
      onCycle: (s) => { if (s.claimed === 0) { empties += 1; if (empties >= 3) ctl.abort(); } },
    });
    const u = await queue.inspect(unknown.workId);
    expect(u?.state).toBe("PENDING"); // NOT claimed, NOT stolen, NOT dead-lettered by the wrong group
    expect(u?.attemptCount).toBe(0);
  });

  it("(O3) work-index.ts wires catchUnknownWork:true with the ownership rationale documented", () => {
    const src = readFileSync(new URL("../work-index.ts", import.meta.url), "utf8");
    expect(src).toMatch(/catchUnknownWork:\s*true/);
    expect(src).toMatch(/sole worker|COMPLETE work-type registry/i);
  });
});

// ===========================================================================
// P. INPUT HARDENING — maxAttempts / RetryPolicy cannot bypass finite retry
// ===========================================================================

describe("§M9.4 P — retry input hardening", () => {
  it("(P1) clampMaxAttempts rejects NaN / Infinity / negative / extreme", () => {
    for (const bad of [undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(clampMaxAttempts(bad)).toBe(WORK_MAX_ATTEMPTS.DEFAULT);
    }
    expect(clampMaxAttempts(-5)).toBe(WORK_MAX_ATTEMPTS.MIN);
    expect(clampMaxAttempts(0)).toBe(WORK_MAX_ATTEMPTS.MIN);
    expect(clampMaxAttempts(1e9)).toBe(WORK_MAX_ATTEMPTS.MAX);
    expect(clampMaxAttempts(3)).toBe(3);
  });

  it("(P2) clampRetryPolicy sanitizes NaN / Infinity / negative and keeps baseMs ≤ maxMs", () => {
    const bad = clampRetryPolicy({ baseMs: Number.NaN, maxMs: Number.POSITIVE_INFINITY, factor: -3 });
    expect(Number.isFinite(bad.baseMs) && Number.isFinite(bad.maxMs) && Number.isFinite(bad.factor)).toBe(true);
    expect(bad.baseMs).toBeLessThanOrEqual(bad.maxMs);
    expect(bad.factor).toBeGreaterThanOrEqual(1);
    const inverted = clampRetryPolicy({ baseMs: 999_999, maxMs: 1_000 });
    expect(inverted.baseMs).toBeLessThanOrEqual(inverted.maxMs); // baseMs capped at maxMs
    expect(computeRetryDelayMs(1, { baseMs: Number.NaN, maxMs: Number.NaN, factor: Number.NaN })).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(computeRetryDelayMs(50, { baseMs: 1, maxMs: 5, factor: 2 }))).toBe(true);
  });

  it("(P3) enqueue clamps a hostile maxAttempts; fail with a hostile policy still produces a finite future available_at", async () => {
    if (skipUnlessLive("R-hardening real-PG")) return;
    // hostile maxAttempts → clamped to a finite budget (Infinity → default; 1e9 → max)
    const inf = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: Number.POSITIVE_INFINITY });
    expect((await queue.inspect(inf.workId))?.maxAttempts).toBe(WORK_MAX_ATTEMPTS.DEFAULT);
    const { workId } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 1e9 });
    expect((await queue.inspect(workId))?.maxAttempts).toBe(WORK_MAX_ATTEMPTS.MAX);

    // hostile retry policy on fail → finite bounded backoff, never negative / NaN
    const { workId: w2 } = await queue.enqueue({ workType: WT, payload: {}, maxAttempts: 5 });
    const c = (await queue.claim("w", { batchSize: 50 })).find((x) => x.workId === w2)!;
    const r = await queue.fail(w2, c.leaseToken, c.leaseOwner, new Error("x"), {
      policy: { baseMs: Number.NEGATIVE_INFINITY, maxMs: Number.NaN, factor: Number.POSITIVE_INFINITY },
    });
    expect(r.outcome).toBe("RETRY_WAIT");
    const snap = await queue.inspect(w2);
    const deltaMs = new Date(snap!.availableAt).getTime() - Date.now();
    expect(deltaMs).toBeGreaterThan(-2_000); // not wildly in the past
    expect(deltaMs).toBeLessThan(90_000_000); // and finitely bounded (< ~24h)
  });
});
