/**
 * @fileoverview W4-B — LIVE PostgreSQL concurrency lane (matrix A–J).
 *
 * Runs ONLY against a local disposable PostgreSQL (TEST_READ_API_DATABASE_URL for the L4 store,
 * EVENT_BACKBONE_DATABASE_URL for the transport DB — two distinct logical databases); without both
 * variables every test here is reported SKIPPED. The embedded PGlite engine is a single connection
 * and cannot prove any of this.
 *
 * Interleavings are FORCED, not hoped for: a delaying projector holds the L4 transaction open
 * (checkpoint row lock + the shared per-user guard) while the competing operation starts on a
 * separate connection.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BackboneReader,
  PoisonEventError,
  applyOrderedEvent,
  consumeBatchOnce,
  fenceAndPurgeUser,
  type ApplyOutcome,
  type BoundSource,
  type L4Transaction,
  type OrderedProjector,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";
import { LIVE, createTestBackboneDatabase, createTestL4Database, type TestDb } from "./test-db.js";
import {
  SOURCE,
  TestProjector,
  appliedEffects,
  createTestEffectTable,
  hasReceipt,
  newOwner,
  orderedEvent,
  publish,
  purgeTestEffects,
  receiptCount,
  shuffled,
  testBinding,
  testEnvelope,
  uniqueConsumer,
  uniqueEventType,
  uniqueProjection,
} from "./test-support.js";

const retry1 = { maxAttempts: 1 };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Holds the L4 transaction open for `holdMs` AFTER the effect is written (row lock + guard still held). */
class HoldingProjector implements OrderedProjector {
  constructor(
    private readonly inner: OrderedProjector,
    private readonly holdMs: number,
  ) {}
  async applyEvent(tx: L4Transaction, event: OrderedStreamEvent): Promise<void> {
    await this.inner.applyEvent(tx, event);
    await sleep(this.holdMs);
  }
}

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`timeout: ${label}`)), ms))]);
}

describe.skipIf(!LIVE)("W4-B live PostgreSQL concurrency (A–J)", () => {
  let l4: TestDb;
  let bb: TestDb;

  beforeAll(async () => {
    l4 = await createTestL4Database();
    bb = await createTestBackboneDatabase();
    await createTestEffectTable(l4.sql);
  }, 30_000);
  afterAll(async () => {
    await l4?.close();
    await bb?.close();
  });

  const apply = (p: ProjectionIdentity, projector: OrderedProjector, event: OrderedStreamEvent, hooks?: { beforeCommit?: () => void | Promise<void> }): Promise<ApplyOutcome> =>
    applyOrderedEvent(l4.sql, { projection: p, bootstrapMode: "FROM_ZERO", projector, retry: retry1, event, hooks });

  const seqs = async (p: ProjectionIdentity, stream: string) => (await appliedEffects(l4.sql, p, stream)).map((e) => e.sequence);
  async function cp(p: ProjectionIdentity, stream: string) {
    const [r] = await l4.sql`
      SELECT last_applied_sequence, stream_state FROM projection_checkpoints
      WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_stream = ${stream}`;
    return r ? { last: Number(r.last_applied_sequence), state: String(r.stream_state) } : null;
  }
  const bufferCount = async (p: ProjectionIdentity, stream: string) =>
    (await l4.sql`SELECT 1 FROM projection_gap_buffer WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_stream = ${stream}`).length;

  it("the lane really runs against two distinct live PostgreSQL databases", async () => {
    expect(l4.engine).toBe("live-pg");
    expect(bb.engine).toBe("live-pg");
    const [a] = await l4.sql`SELECT current_database() AS db, version() AS v`;
    const [b] = await bb.sql`SELECT current_database() AS db`;
    expect(String(a.db)).not.toBe(String(b.db));
    expect(String(a.v)).toMatch(/PostgreSQL 17/);
  });

  it("A. two consumer instances race on the SAME event / SAME stream → the projector effect occurs once", async () => {
    for (let i = 0; i < 12; i++) {
      const p = uniqueProjection();
      const o = newOwner();
      const inner = new TestProjector(p);
      const slow = new HoldingProjector(inner, 60);
      const event = orderedEvent(o, 1);
      const [r1, r2] = await Promise.all([apply(p, slow, event), apply(p, slow, { ...event })]);
      expect([r1.outcome, r2.outcome].sort(), `iteration ${i}`).toEqual(["APPLIED", "DUPLICATE"]);
      expect(await seqs(p, o.stream)).toEqual([1]);
      expect(inner.calls).toHaveLength(1);
      expect(await cp(p, o.stream)).toEqual({ last: 1, state: "LIVE" });
    }
  }, 60_000);

  it("A1. the same race on an EXISTING stream (the checkpoint row is already committed) → the effect still occurs once", async () => {
    // a brand-new stream is additionally serialized by the unique-index conflict wait on the checkpoint INSERT;
    // only an existing checkpoint row exercises the explicit row lock
    for (let i = 0; i < 12; i++) {
      const p = uniqueProjection();
      const o = newOwner();
      const inner = new TestProjector(p);
      const slow = new HoldingProjector(inner, 80);
      await apply(p, new TestProjector(p), orderedEvent(o, 1));
      const event = orderedEvent(o, 2);
      const [r1, r2] = await Promise.all([apply(p, slow, event), apply(p, slow, { ...event })]);
      expect([r1.outcome, r2.outcome].sort(), `iteration ${i}`).toEqual(["APPLIED", "DUPLICATE"]);
      expect(await seqs(p, o.stream)).toEqual([1, 2]);
      expect(inner.calls).toHaveLength(1);
      expect(await cp(p, o.stream)).toEqual({ last: 2, state: "LIVE" });
    }
  }, 60_000);

  it("E1. concurrent N and N+1 on an EXISTING stream → each applied exactly once, in order", async () => {
    for (let i = 0; i < 12; i++) {
      const p = uniqueProjection();
      const o = newOwner();
      const inner = new TestProjector(p);
      const slow = new HoldingProjector(inner, 60);
      await apply(p, new TestProjector(p), orderedEvent(o, 1));
      const order = i % 2 === 0 ? [2, 3] : [3, 2];
      await Promise.all(order.map((s) => apply(p, slow, orderedEvent(o, s))));
      expect(await seqs(p, o.stream), `iteration ${i}`).toEqual([1, 2, 3]);
      expect(inner.calls.map((c) => c.sequence).sort((a, b) => a - b)).toEqual([2, 3]); // no event applied twice
      expect(await cp(p, o.stream)).toEqual({ last: 3, state: "LIVE" });
      expect(await bufferCount(p, o.stream)).toBe(0);
    }
  }, 60_000);

  it("A2. two consumer INSTANCES draining the same backbone concurrently apply every event exactly once", async () => {
    const p = uniqueProjection();
    const consumer = uniqueConsumer();
    const eventType = uniqueEventType();
    const o = newOwner();
    let t = 0;
    for (const s of [1, 2, 3, 4, 5, 6]) await publish(bb.sql, testEnvelope(o, s, { type: eventType }), `2026-09-08T09:00:0${t++}Z`);
    const inner = new TestProjector(p);
    const sources: BoundSource[] = [{ binding: testBinding("FROM_ZERO", SOURCE, eventType), projector: new HoldingProjector(inner, 25) }];
    const run = () => consumeBatchOnce({ reader: new BackboneReader(bb.sql, consumer), l4: l4.sql, projection: p, sources, retry: retry1, batchSize: 100 });
    await Promise.all([run(), run()]);
    await run(); // a trailing pass settles anything one instance saw as GAP while the other held the stream
    expect(await seqs(p, o.stream)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(inner.calls.map((c) => c.sequence).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]); // each effect ran exactly once
    expect(await cp(p, o.stream)).toEqual({ last: 6, state: "LIVE" });
    expect(await receiptCount(bb.sql, consumer)).toBe(6);
  }, 60_000);

  it("B. duplicate delivery AFTER the L4 commit, BEFORE the backbone ack → no double effect", async () => {
    const p = uniqueProjection();
    const eventType = uniqueEventType();
    const o = newOwner();
    const inner = new TestProjector(p);
    const consumer = uniqueConsumer();
    await publish(bb.sql, testEnvelope(o, 1, { type: eventType }));
    const sources: BoundSource[] = [{ binding: testBinding("FROM_ZERO", SOURCE, eventType), projector: inner }];
    const instance = (failpoints?: Parameters<typeof consumeBatchOnce>[0]["failpoints"]) =>
      consumeBatchOnce({ reader: new BackboneReader(bb.sql, consumer), l4: l4.sql, projection: p, sources, retry: retry1, batchSize: 10, failpoints });
    let second: Awaited<ReturnType<typeof instance>> | undefined;
    const first = await instance({
      // instance 1 has committed L4 but not acked: instance 2 now fetches the SAME (still unreceipted) message
      afterL4CommitBeforeAck: async () => {
        second = await instance();
      },
    });
    expect(first.byOutcome).toEqual({ APPLIED: 1 });
    expect(second?.byOutcome).toEqual({ DUPLICATE: 1 });
    expect(await seqs(p, o.stream)).toEqual([1]);
    expect(await receiptCount(bb.sql, consumer)).toBe(1); // both acked, one receipt row
  }, 30_000);

  it("C. a crash/failpoint BEFORE the L4 commit → redelivery applies exactly once", async () => {
    const p = uniqueProjection();
    const eventType = uniqueEventType();
    const o = newOwner();
    const inner = new TestProjector(p);
    const consumer = uniqueConsumer();
    const id = await publish(bb.sql, testEnvelope(o, 1, { type: eventType }));
    const sources: BoundSource[] = [{ binding: testBinding("FROM_ZERO", SOURCE, eventType), projector: inner }];
    const run = (failpoints?: Parameters<typeof consumeBatchOnce>[0]["failpoints"]) =>
      consumeBatchOnce({ reader: new BackboneReader(bb.sql, consumer), l4: l4.sql, projection: p, sources, retry: retry1, batchSize: 10, failpoints });
    await expect(run({ beforeL4Commit: () => { throw new Error("crash"); } })).rejects.toThrow("crash");
    expect(await seqs(p, o.stream)).toEqual([]);
    expect(await hasReceipt(bb.sql, consumer, id)).toBe(false);
    await run();
    expect(await seqs(p, o.stream)).toEqual([1]);
    expect(await hasReceipt(bb.sql, consumer, id)).toBe(true);
  }, 30_000);

  it("D. a crash/failpoint AFTER the L4 commit, BEFORE the ack → redelivery is classified DUPLICATE", async () => {
    const p = uniqueProjection();
    const eventType = uniqueEventType();
    const o = newOwner();
    const inner = new TestProjector(p);
    const consumer = uniqueConsumer();
    await publish(bb.sql, testEnvelope(o, 1, { type: eventType }));
    const sources: BoundSource[] = [{ binding: testBinding("FROM_ZERO", SOURCE, eventType), projector: inner }];
    const run = (failpoints?: Parameters<typeof consumeBatchOnce>[0]["failpoints"]) =>
      consumeBatchOnce({ reader: new BackboneReader(bb.sql, consumer), l4: l4.sql, projection: p, sources, retry: retry1, batchSize: 10, failpoints });
    await expect(run({ afterL4CommitBeforeAck: () => { throw new Error("crash"); } })).rejects.toThrow("crash");
    expect(await seqs(p, o.stream)).toEqual([1]);
    const again = await run();
    expect(again.byOutcome).toEqual({ DUPLICATE: 1 });
    expect(await seqs(p, o.stream)).toEqual([1]);
    expect(inner.calls).toHaveLength(1);
  }, 30_000);

  it("E. same-stream CONCURRENT seq N and N+1 → the final order is correct", async () => {
    for (let i = 0; i < 15; i++) {
      const p = uniqueProjection();
      const o = newOwner();
      const projector = new HoldingProjector(new TestProjector(p), 20);
      const order = i % 2 === 0 ? [1, 2] : [2, 1];
      await Promise.all(order.map((s, k) => sleep(k * (i % 3)).then(() => apply(p, projector, orderedEvent(o, s)))));
      expect(await seqs(p, o.stream), `iteration ${i}`).toEqual([1, 2]);
      expect(await cp(p, o.stream)).toEqual({ last: 2, state: "LIVE" });
      expect(await bufferCount(p, o.stream)).toBe(0);
    }
  }, 60_000);

  it("F. same-stream N and N+2 arrive before N+1 → N+2 is buffered, and the state converges after N+1", async () => {
    for (let i = 0; i < 10; i++) {
      const p = uniqueProjection();
      const o = newOwner();
      const projector = new HoldingProjector(new TestProjector(p), 15);
      // 1 and 3 race first (3 can only be buffered), 2 closes the gap afterwards
      const [r1, r3] = await Promise.all([apply(p, projector, orderedEvent(o, 1)), apply(p, projector, orderedEvent(o, 3))]);
      expect(new Set([r1.outcome, r3.outcome])).toEqual(new Set(["APPLIED", "BUFFERED_GAP"]));
      expect(await seqs(p, o.stream)).toEqual([1]);
      expect(await bufferCount(p, o.stream)).toBe(1);
      await apply(p, projector, orderedEvent(o, 2));
      expect(await seqs(p, o.stream), `iteration ${i}`).toEqual([1, 2, 3]);
      expect(await cp(p, o.stream)).toEqual({ last: 3, state: "LIVE" });
      expect(await bufferCount(p, o.stream)).toBe(0);
    }
  }, 60_000);

  it("F2. any concurrent interleaving of 1..8 converges to the single reference outcome", async () => {
    for (const seed of [1, 4, 9, 16, 25]) {
      const p = uniqueProjection();
      const o = newOwner();
      const projector = new HoldingProjector(new TestProjector(p), 5);
      await Promise.all(shuffled([1, 2, 3, 4, 5, 6, 7, 8], seed).map((s) => apply(p, projector, orderedEvent(o, s))));
      expect(await seqs(p, o.stream), `seed ${seed}`).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(await cp(p, o.stream)).toEqual({ last: 8, state: "LIVE" });
    }
  }, 60_000);

  it("G. different learner streams are NOT globally serialized (stream B completes while stream A's transaction is still open)", async () => {
    const p = uniqueProjection();
    const a = newOwner();
    const b = newOwner();
    const bCommitted = deferred();
    const inner = new TestProjector(p);
    const blockedA: OrderedProjector = {
      async applyEvent(tx, event) {
        await inner.applyEvent(tx, event);
        // stream A keeps its transaction (row lock + guard) OPEN until stream B has fully committed
        await bCommitted.promise;
      },
    };
    const aRun = apply(p, blockedA, orderedEvent(a, 1));
    await sleep(100); // A is now inside its transaction holding its locks
    const bRun = apply(p, new TestProjector(p), orderedEvent(b, 1)).then((r) => {
      bCommitted.resolve();
      return r;
    });
    const [ra, rb] = await withTimeout(Promise.all([aRun, bRun]), 10_000, "stream B was serialized behind stream A");
    expect(ra.outcome).toBe("APPLIED");
    expect(rb.outcome).toBe("APPLIED");
    // …and many streams in parallel all finish
    const owners = Array.from({ length: 24 }, () => newOwner());
    const results = await Promise.all(owners.map((o) => apply(p, new HoldingProjector(new TestProjector(p), 30), orderedEvent(o, 1))));
    expect(results.every((r) => r.outcome === "APPLIED")).toBe(true);
  }, 60_000);

  it("H. a poison event for stream A → stream B (concurrent) continues", async () => {
    for (let i = 0; i < 6; i++) {
      const p = uniqueProjection();
      const a = newOwner();
      const b = newOwner();
      const projector = new HoldingProjector(
        new TestProjector(p, (e) => (e.sourceStream === a.stream && e.sequence === 2 ? new PoisonEventError("BAD", "poison") : null)),
        15,
      );
      const work: Array<Promise<ApplyOutcome>> = [];
      for (const s of [1, 2, 3]) work.push(apply(p, projector, orderedEvent(a, s)));
      for (const s of [1, 2, 3, 4]) work.push(apply(p, projector, orderedEvent(b, s)));
      await Promise.all(work);
      expect(await cp(p, a.stream), `iteration ${i}`).toEqual({ last: 1, state: "QUARANTINED" });
      expect(await cp(p, b.stream)).toEqual({ last: 4, state: "LIVE" });
      expect(await seqs(p, a.stream)).toEqual([1]);
      expect(await seqs(p, b.stream)).toEqual([1, 2, 3, 4]);
    }
  }, 60_000);

  it("I. a quarantine commit, then a simulated ack failure → concurrent redeliveries stay idempotently quarantined", async () => {
    const p = uniqueProjection();
    const eventType = uniqueEventType();
    const o = newOwner();
    const consumer = uniqueConsumer();
    const inner = new TestProjector(p, () => new PoisonEventError("BAD", "poison"));
    const id = await publish(bb.sql, testEnvelope(o, 1, { type: eventType }));
    const sources: BoundSource[] = [{ binding: testBinding("FROM_ZERO", SOURCE, eventType), projector: inner }];
    const run = (failpoints?: Parameters<typeof consumeBatchOnce>[0]["failpoints"]) =>
      consumeBatchOnce({ reader: new BackboneReader(bb.sql, consumer), l4: l4.sql, projection: p, sources, retry: retry1, batchSize: 10, failpoints });
    await expect(run({ afterL4CommitBeforeAck: () => { throw new Error("ack failed"); } })).rejects.toThrow("ack failed");
    await Promise.all([run(), run(), run()]); // concurrent redelivery
    const rows = await l4.sql`SELECT attempt_count, state FROM projection_quarantine WHERE projection_name = ${p.name} AND projection_version = ${p.version}`;
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].attempt_count)).toBe(1);
    expect(inner.calls).toHaveLength(1); // the projector ran once, ever
    expect(await hasReceipt(bb.sql, consumer, id)).toBe(true);
  }, 30_000);

  it("J1. fenceAndPurgeUser started while a late event is IN FLIGHT: the purge waits, then removes everything — no resurrection", async () => {
    for (let i = 0; i < 6; i++) {
      const p = uniqueProjection();
      const o = newOwner();
      await apply(p, new TestProjector(p), orderedEvent(o, 1)); // existing durable state
      const late = apply(p, new HoldingProjector(new TestProjector(p), 150), orderedEvent(o, 2));
      await sleep(50); // the late event holds the shared guard + checkpoint lock
      const purge = fenceAndPurgeUser(l4.sql, o.userId, { purgers: [purgeTestEffects] });
      await Promise.all([late, purge]);
      expect(await seqs(p, o.stream), `iteration ${i}`).toEqual([]);
      expect(await cp(p, o.stream)).toBeNull();
      expect((await l4.sql`SELECT 1 FROM projection_subject_fence WHERE user_id = ${o.userId}::uuid`).length).toBe(1);
      // and afterwards the fence holds
      expect(await apply(p, new TestProjector(p), orderedEvent(o, 3))).toEqual({ outcome: "FENCED" });
    }
  }, 60_000);

  it("J2. a late event arriving while the purge transaction is OPEN waits for it and is then FENCED — no resurrection", async () => {
    for (let i = 0; i < 6; i++) {
      const p = uniqueProjection();
      const o = newOwner();
      await apply(p, new TestProjector(p), orderedEvent(o, 1));
      const purge = fenceAndPurgeUser(l4.sql, o.userId, {
        purgers: [purgeTestEffects],
        beforeCommit: () => sleep(150), // the purge keeps its exclusive guard + uncommitted fence for a while
      });
      await sleep(50);
      const late = apply(p, new TestProjector(p), orderedEvent(o, 2));
      const [, outcome] = await Promise.all([purge, late]);
      expect(outcome, `iteration ${i}`).toEqual({ outcome: "FENCED" });
      expect(await seqs(p, o.stream)).toEqual([]);
      expect(await cp(p, o.stream)).toBeNull();
      expect(await bufferCount(p, o.stream)).toBe(0);
    }
  }, 60_000);

  it("J3. a randomized storm of late events racing the purge never leaves a user-owned row behind", async () => {
    for (let i = 0; i < 8; i++) {
      const p = uniqueProjection();
      const o = newOwner();
      const projector = new TestProjector(p);
      const events = [1, 2, 3, 5, 8].map((s, k) => sleep((k * 7 + i * 3) % 23).then(() => apply(p, projector, orderedEvent(o, s))));
      const purge = sleep((i * 5) % 31).then(() => fenceAndPurgeUser(l4.sql, o.userId, { purgers: [purgeTestEffects] }));
      await Promise.all([...events, purge]);
      // whatever the interleaving, a straggler after the fence is FENCED and the user owns nothing
      await Promise.all([6, 9].map((s) => apply(p, projector, orderedEvent(o, s))));
      const left = {
        cp: (await l4.sql`SELECT 1 FROM projection_checkpoints WHERE user_id = ${o.userId}::uuid`).length,
        buf: (await l4.sql`SELECT 1 FROM projection_gap_buffer WHERE user_id = ${o.userId}::uuid`).length,
        fx: (await l4.sql`SELECT 1 FROM w4b_test_effects WHERE user_id = ${o.userId}::uuid`).length,
        fence: (await l4.sql`SELECT 1 FROM projection_subject_fence WHERE user_id = ${o.userId}::uuid`).length,
      };
      expect(left, `iteration ${i}`).toEqual({ cp: 0, buf: 0, fx: 0, fence: 1 });
    }
  }, 90_000);
});
