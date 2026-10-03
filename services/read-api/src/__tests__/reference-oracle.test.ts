/**
 * @fileoverview W4-B — the TEST-ONLY deterministic reference model used as an ORACLE. The oracle
 * (`oracle()` in test-support) re-states R9 in a few lines of pure logic; the engine, with its SQL,
 * locks and buffer, must agree with it for any delivery of any sequence set: duplicates, gaps,
 * reordering, retries and a snapshot baseline. The reference reducer is never shipped.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applyOrderedEvent,
  attachSnapshotAtWatermark,
  type BootstrapMode,
  type OrderedProjector,
  type ProjectionIdentity,
} from "../index.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { SOURCE, TestProjector, appliedEffects, createTestEffectTable, newOwner, oracle, orderedEvent, shuffled, snapshotMarker, uniqueProjection } from "./test-support.js";

let db: TestDb;
const retry3 = { maxAttempts: 3 };

beforeAll(async () => {
  db = await createTestL4Database();
  await createTestEffectTable(db.sql);
});
afterAll(async () => {
  await db?.close();
});

/** A tiny seeded PRNG so every case is reproducible. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** A delivery: a random subset of 1..max with random duplicates, in random order. */
function randomDelivery(seed: number, max = 12): number[] {
  const r = rng(seed);
  const picked: number[] = [];
  for (let s = 1; s <= max; s++) if (r() < 0.7) picked.push(s);
  const dupes = picked.filter(() => r() < 0.35);
  return shuffled([...picked, ...dupes], seed * 7 + 1);
}

const offer = (p: ProjectionIdentity, projector: OrderedProjector, owner: ReturnType<typeof newOwner>, seq: number, mode: BootstrapMode) =>
  applyOrderedEvent(db.sql, { projection: p, bootstrapMode: mode, projector, retry: retry3, event: orderedEvent(owner, seq) });

async function snapshot(p: ProjectionIdentity, stream: string) {
  const [cp] = await db.sql`
    SELECT last_applied_sequence, stream_state FROM projection_checkpoints
    WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_stream = ${stream}`;
  const buf = await db.sql`
    SELECT sequence FROM projection_gap_buffer
    WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_stream = ${stream} ORDER BY sequence`;
  return {
    last: cp ? Number(cp.last_applied_sequence) : 0,
    state: cp ? String(cp.stream_state) : null,
    buffered: buf.map((b) => Number(b.sequence)),
  };
}

describe("W4-B reference oracle — the engine agrees with R9 for any delivery", () => {
  it("the oracle itself: contiguous prefix applied, the rest buffered, duplicates and stale ignored", () => {
    expect(oracle(0, [3, 1, 2, 2, 5])).toEqual({ applied: [1, 2, 3], buffered: [5], state: "GAP" });
    expect(oracle(0, [2, 3])).toEqual({ applied: [], buffered: [2, 3], state: "GAP" });
    expect(oracle(4, [1, 2, 5, 6, 7, 9])).toEqual({ applied: [5, 6, 7], buffered: [9], state: "GAP" });
    expect(oracle(4, [5, 6])).toEqual({ applied: [5, 6], buffered: [], state: "LIVE" });
    expect(oracle(0, [])).toEqual({ applied: [], buffered: [], state: "LIVE" });
  });

  it("FROM_ZERO: 40 random deliveries (duplicates + reordering + gaps) match the oracle", async () => {
    for (let seed = 1; seed <= 40; seed++) {
      const p = uniqueProjection();
      const o = newOwner();
      const projector = new TestProjector(p);
      const delivery = randomDelivery(seed);
      for (const s of delivery) await offer(p, projector, o, s, "FROM_ZERO");
      const expected = oracle(0, delivery);
      const got = await snapshot(p, o.stream);
      const ctx = `seed ${seed} delivery ${JSON.stringify(delivery)}`;
      expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence), ctx).toEqual(expected.applied);
      expect(got.last, ctx).toBe(expected.applied.length > 0 ? expected.applied[expected.applied.length - 1] : 0);
      expect(got.buffered, ctx).toEqual(expected.buffered);
      if (delivery.length > 0) expect(got.state, ctx).toBe(expected.state);
      // every applied effect ran EXACTLY once
      expect(projector.calls.map((c) => c.sequence).sort((a, b) => a - b), ctx).toEqual(expected.applied);
    }
  }, 120_000);

  it("SNAPSHOT_REQUIRED: random deliveries then a baseline at a random W match oracle(W, delivery)", async () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed * 31);
      const baseline = Math.floor(r() * 7); // 0..6
      const p = uniqueProjection();
      const o = newOwner();
      const projector = new TestProjector(p);
      const delivery = randomDelivery(seed + 100);
      for (const s of delivery) await offer(p, projector, o, s, "SNAPSHOT_REQUIRED");
      expect((await appliedEffects(db.sql, p, o.stream)).length, "nothing applied while WARMING").toBe(0);

      await attachSnapshotAtWatermark(db.sql, {
        projection: p,
        sourceName: SOURCE,
        sourceStream: o.stream,
        userId: o.userId,
        bootstrapMode: "SNAPSHOT_REQUIRED",
        watermark: baseline,
        applySnapshot: snapshotMarker(p, o, baseline),
        projector,
        retry: retry3,
      });
      const expected = oracle(baseline, delivery);
      const got = await snapshot(p, o.stream);
      const ctx = `seed ${seed} W=${baseline} delivery ${JSON.stringify(delivery)}`;
      const events = (await appliedEffects(db.sql, p, o.stream)).filter((e) => e.kind === "EVENT").map((e) => e.sequence);
      expect(events, ctx).toEqual(expected.applied);
      expect(got.buffered, ctx).toEqual(expected.buffered);
      expect(got.last, ctx).toBe(expected.applied.length > 0 ? expected.applied[expected.applied.length - 1] : baseline);
      expect(got.state, ctx).toBe(expected.state);
    }
  }, 120_000);

  it("transient projector failures within the retry bound do not change the oracle outcome", async () => {
    for (let seed = 1; seed <= 15; seed++) {
      const p = uniqueProjection();
      const o = newOwner();
      const r = rng(seed * 13);
      const flaky = new TestProjector(p, (_e, call) => (call < 3 && r() < 0.5 ? new Error("transient") : null));
      const delivery = randomDelivery(seed + 300, 8);
      for (const s of delivery) await offer(p, flaky, o, s, "FROM_ZERO");
      const expected = oracle(0, delivery);
      expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence), `seed ${seed}`).toEqual(expected.applied);
      expect((await snapshot(p, o.stream)).buffered, `seed ${seed}`).toEqual(expected.buffered);
    }
  }, 120_000);

  it("a delivery that is a permutation of 1..N always converges to fully applied and LIVE", async () => {
    for (let seed = 1; seed <= 25; seed++) {
      const p = uniqueProjection();
      const o = newOwner();
      const projector = new TestProjector(p);
      const n = 3 + (seed % 9);
      const delivery = shuffled(Array.from({ length: n }, (_, i) => i + 1), seed);
      for (const s of delivery) await offer(p, projector, o, s, "FROM_ZERO");
      expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence), `seed ${seed}`).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      expect(await snapshot(p, o.stream)).toMatchObject({ last: n, state: "LIVE", buffered: [] });
    }
  }, 120_000);
});
