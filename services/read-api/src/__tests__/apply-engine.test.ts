/**
 * @fileoverview W4-B — the ordered-stream apply engine (hermetic matrix). Runs on the embedded
 * PGlite engine by default and on a live local PostgreSQL when TEST_READ_API_DATABASE_URL is set.
 * It uses the TEST-ONLY projector; no real source and no read-model row exists.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PoisonEventError,
  UnsupportedOrderingModelError,
  applyOrderedEvent,
  defineOrderedSourceBinding,
  InvalidProjectionInputError,
  type ApplyOutcome,
  type BootstrapMode,
  type OrderedProjector,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import {
  OTHER_SOURCE,
  SOURCE,
  TestProjector,
  appliedEffects,
  createTestEffectTable,
  newOwner,
  oracle,
  orderedEvent,
  shuffled,
  uniqueProjection,
} from "./test-support.js";

let db: TestDb;
const retry1 = { maxAttempts: 1 };

beforeAll(async () => {
  db = await createTestL4Database();
  await createTestEffectTable(db.sql);
});
afterAll(async () => {
  await db?.close();
});

function apply(
  projection: ProjectionIdentity,
  projector: OrderedProjector,
  event: OrderedStreamEvent,
  bootstrapMode: BootstrapMode = "FROM_ZERO",
  retry = retry1,
): Promise<ApplyOutcome> {
  return applyOrderedEvent(db.sql, { projection, bootstrapMode, projector, retry, event });
}

async function checkpoint(projection: ProjectionIdentity, stream: string, sourceName = SOURCE) {
  const rows = await db.sql`
    SELECT last_applied_sequence, highest_seen_sequence, stream_state, baseline_attached, bootstrap_mode, last_applied_at, as_of, user_id
    FROM projection_checkpoints
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${stream}
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    last: Number(r.last_applied_sequence),
    highest: Number(r.highest_seen_sequence),
    state: String(r.stream_state),
    attached: Boolean(r.baseline_attached),
    mode: String(r.bootstrap_mode),
    lastAppliedAt: r.last_applied_at,
    asOf: r.as_of,
    userId: r.user_id === null ? null : String(r.user_id),
  };
}

async function bufferedSequences(projection: ProjectionIdentity, stream: string, sourceName = SOURCE): Promise<number[]> {
  const rows = await db.sql`
    SELECT sequence FROM projection_gap_buffer
    WHERE projection_name = ${projection.name} AND projection_version = ${projection.version}
      AND source_name = ${sourceName} AND source_stream = ${stream}
    ORDER BY sequence
  `;
  return rows.map((r) => Number(r.sequence));
}

describe("W4-B apply engine — natural sequence idempotency (no inbox)", () => {
  it("creates the checkpoint on first sight: FROM_ZERO starts LIVE at 0, then advances with the freshness metadata", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    expect(await checkpoint(p, o.stream)).toBeNull();
    const r = await apply(p, new TestProjector(p), orderedEvent(o, 1));
    expect(r).toMatchObject({ outcome: "APPLIED", appliedThrough: 1, drained: 0, streamState: "LIVE", blockedBy: null });
    const cp = await checkpoint(p, o.stream);
    expect(cp).toMatchObject({ last: 1, highest: 1, state: "LIVE", attached: true, mode: "FROM_ZERO", userId: o.userId });
    expect(cp?.lastAppliedAt).not.toBeNull();
    expect(new Date(String(cp?.asOf)).toISOString()).toBe("2026-09-08T09:00:00.000Z"); // as_of = the source fact's time
  });

  it("an expected sequence is applied exactly once and in order", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const seq of [1, 2, 3]) await apply(p, projector, orderedEvent(o, seq));
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1, 2, 3]);
    expect(projector.calls.map((c) => c.sequence)).toEqual([1, 2, 3]);
  });

  it("a redelivered event (seq <= last_applied_sequence) is an idempotent DUPLICATE — the effect is NOT reapplied", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    const e1 = orderedEvent(o, 1);
    await apply(p, projector, e1);
    await apply(p, projector, orderedEvent(o, 2));
    const again = await apply(p, projector, e1);
    expect(again).toMatchObject({ outcome: "DUPLICATE", lastAppliedSequence: 2 });
    // …even redelivered with a DIFFERENT event id: the producer sequence is the identity
    expect((await apply(p, projector, orderedEvent(o, 2))).outcome).toBe("DUPLICATE");
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1, 2]);
    expect((await checkpoint(p, o.stream))?.last).toBe(2);
  });

  it("does not depend on arrival order: any delivery order of 1..6 converges to the oracle", async () => {
    for (const seed of [1, 2, 3, 5, 8, 13]) {
      const p = uniqueProjection();
      const o = newOwner();
      const projector = new TestProjector(p);
      const seqs = shuffled([1, 2, 3, 4, 5, 6], seed);
      for (const seq of seqs) await apply(p, projector, orderedEvent(o, seq));
      const expected = oracle(0, seqs);
      expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence), `seed ${seed}`).toEqual(expected.applied);
      expect(await checkpoint(p, o.stream)).toMatchObject({ last: 6, state: "LIVE" });
      expect(await bufferedSequences(p, o.stream)).toEqual([]);
    }
  });

  it("a duplicate delivery of a BUFFERED event creates no second buffer row", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await apply(p, projector, orderedEvent(o, 1));
    const ahead = orderedEvent(o, 3);
    await apply(p, projector, ahead);
    await apply(p, projector, ahead);
    await apply(p, projector, orderedEvent(o, 3)); // a different event id, same sequence
    expect(await bufferedSequences(p, o.stream)).toEqual([3]);
  });
});

describe("W4-B apply engine — gap discipline (R9)", () => {
  it("a gap is NEVER applied across: seq 3 after 1 is durably buffered and only this stream pauses in GAP", async () => {
    const p = uniqueProjection();
    const a = newOwner();
    const b = newOwner();
    const projector = new TestProjector(p);
    await apply(p, projector, orderedEvent(a, 1));
    const r = await apply(p, projector, orderedEvent(a, 3));
    expect(r).toMatchObject({ outcome: "BUFFERED_GAP", lastAppliedSequence: 1, streamState: "GAP" });
    expect((await appliedEffects(db.sql, p, a.stream)).map((e) => e.sequence)).toEqual([1]);
    expect(await checkpoint(p, a.stream)).toMatchObject({ last: 1, highest: 3, state: "GAP" });
    expect(await bufferedSequences(p, a.stream)).toEqual([3]);

    // the unrelated stream keeps flowing
    expect((await apply(p, projector, orderedEvent(b, 1))).outcome).toBe("APPLIED");
    expect((await apply(p, projector, orderedEvent(b, 2))).outcome).toBe("APPLIED");
  });

  it("the buffered event is persisted with its validated envelope (survives a restart)", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await apply(p, projector, orderedEvent(o, 1));
    const ahead = orderedEvent(o, 4);
    await apply(p, projector, ahead);
    const [row] = await db.sql`
      SELECT event_id, user_id, envelope FROM projection_gap_buffer
      WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_stream = ${o.stream} AND sequence = 4
    `;
    expect(String(row.event_id)).toBe(ahead.eventId);
    expect(String(row.user_id)).toBe(o.userId);
    const stored = typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope;
    expect(stored).toMatchObject({ eventId: ahead.eventId, aggregateVersion: 4 });
    // a "restarted" engine (a new projector instance, no memory) heals the gap from the durable buffer
    const fresh = new TestProjector(p);
    await apply(p, fresh, orderedEvent(o, 2));
    await apply(p, fresh, orderedEvent(o, 3));
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1, 2, 3, 4]);
    expect(fresh.calls.map((c) => c.sequence)).toEqual([2, 3, 4]);
  });

  it("the missing sequence heals the gap and drains the contiguous buffer in order; the stream returns to LIVE", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await apply(p, projector, orderedEvent(o, 1));
    for (const seq of [3, 4, 5]) await apply(p, projector, orderedEvent(o, seq));
    const healed = await apply(p, projector, orderedEvent(o, 2));
    expect(healed).toMatchObject({ outcome: "APPLIED", appliedThrough: 5, drained: 3, streamState: "LIVE" });
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(await bufferedSequences(p, o.stream)).toEqual([]);
    expect(await checkpoint(p, o.stream)).toMatchObject({ last: 5, highest: 5, state: "LIVE" });
  });

  it("a SECOND gap stays blocked: healing stops at the next missing sequence", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await apply(p, projector, orderedEvent(o, 1));
    for (const seq of [3, 5, 6]) await apply(p, projector, orderedEvent(o, seq));
    const r = await apply(p, projector, orderedEvent(o, 2));
    expect(r).toMatchObject({ outcome: "APPLIED", appliedThrough: 3, drained: 1, streamState: "GAP" });
    expect(await bufferedSequences(p, o.stream)).toEqual([5, 6]);
    expect(await checkpoint(p, o.stream)).toMatchObject({ last: 3, highest: 6, state: "GAP" });
    // …and 4 finally closes it
    expect((await apply(p, projector, orderedEvent(o, 4))).outcome).toBe("APPLIED");
    expect(await checkpoint(p, o.stream)).toMatchObject({ last: 6, state: "LIVE" });
  });

  it("different streams, different sources and different projection VERSIONS are isolated", async () => {
    const p1 = uniqueProjection(1);
    const p2: ProjectionIdentity = { name: p1.name, version: 2 };
    const a = newOwner();
    const b = newOwner();
    const pr1 = new TestProjector(p1);
    const pr2 = new TestProjector(p2);
    await apply(p1, pr1, orderedEvent(a, 1));
    await apply(p1, pr1, orderedEvent(a, 2));
    // the SAME stream under another VERSION starts fresh (v_old / v_next coexist, no collision)
    expect((await apply(p2, pr2, orderedEvent(a, 1))).outcome).toBe("APPLIED");
    expect((await checkpoint(p1, a.stream))?.last).toBe(2);
    expect((await checkpoint(p2, a.stream))?.last).toBe(1);
    // another source name with the same stream id is a different stream
    expect((await apply(p1, pr1, orderedEvent(a, 1, { sourceName: OTHER_SOURCE }))).outcome).toBe("APPLIED");
    expect((await checkpoint(p1, a.stream, OTHER_SOURCE))?.last).toBe(1);
    // and an unrelated stream
    expect((await apply(p1, pr1, orderedEvent(b, 1))).outcome).toBe("APPLIED");
    // a gap buffered in v1 does not exist in v2
    await apply(p1, pr1, orderedEvent(a, 9));
    expect(await bufferedSequences(p1, a.stream)).toEqual([9]);
    expect(await bufferedSequences(p2, a.stream)).toEqual([]);
  });
});

describe("W4-B apply engine — SNAPSHOT_REQUIRED warming", () => {
  it("a SNAPSHOT_REQUIRED stream stays WARMING: events are durably buffered and NOTHING is applied", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    const r1 = await apply(p, projector, orderedEvent(o, 1), "SNAPSHOT_REQUIRED");
    const r2 = await apply(p, projector, orderedEvent(o, 2), "SNAPSHOT_REQUIRED");
    expect(r1).toMatchObject({ outcome: "BUFFERED_WARMING", streamState: "WARMING" });
    expect(r2.outcome).toBe("BUFFERED_WARMING");
    expect(projector.calls).toEqual([]);
    expect(await appliedEffects(db.sql, p, o.stream)).toEqual([]);
    expect(await checkpoint(p, o.stream)).toMatchObject({ last: 0, highest: 2, state: "WARMING", attached: false, mode: "SNAPSHOT_REQUIRED" });
    expect(await bufferedSequences(p, o.stream)).toEqual([1, 2]);
  });

  it("a checkpoint created under one bootstrap mode rejects a caller asserting another", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await apply(p, projector, orderedEvent(o, 1), "SNAPSHOT_REQUIRED");
    await expect(apply(p, projector, orderedEvent(o, 2), "FROM_ZERO")).rejects.toMatchObject({ code: "BOOTSTRAP_MODE_MISMATCH" });
  });
});

describe("W4-B apply engine — one L4 transaction (effect + checkpoint atomicity)", () => {
  it("a projector failure does NOT advance the checkpoint and leaves no effect (retry bound reached → quarantine)", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const failing = new TestProjector(p, (e) => (e.sequence === 2 ? new Error("boom: transient") : null));
    await apply(p, failing, orderedEvent(o, 1));
    const r = await apply(p, failing, orderedEvent(o, 2), "FROM_ZERO", { maxAttempts: 2 });
    expect(r).toMatchObject({ outcome: "QUARANTINED", errorCode: "PROJECTOR_RETRY_EXHAUSTED", attempts: 2, streamState: "QUARANTINED" });
    expect(await checkpoint(p, o.stream)).toMatchObject({ last: 1, state: "QUARANTINED" });
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1]); // the failed effect left no trace
    expect(failing.calls.filter((c) => c.sequence === 2)).toHaveLength(2); // exactly the bound, no infinite loop
  });

  it("a failure injected just BEFORE COMMIT rolls back the effect AND the checkpoint together", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await expect(
      applyOrderedEvent(db.sql, {
        projection: p,
        bootstrapMode: "FROM_ZERO",
        projector,
        retry: retry1,
        event: orderedEvent(o, 1),
        hooks: {
          beforeCommit: () => {
            throw new Error("simulated crash before the L4 commit");
          },
        },
      }),
    ).rejects.toThrow(/simulated crash/);
    expect(projector.calls).toHaveLength(1); // the effect RAN inside the transaction …
    expect(await appliedEffects(db.sql, p, o.stream)).toEqual([]); // … and left nothing behind
    expect(await checkpoint(p, o.stream)).toBeNull(); // … and no checkpoint was created or advanced
    // redelivery applies exactly once
    expect((await apply(p, projector, orderedEvent(o, 1))).outcome).toBe("APPLIED");
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1]);
  });

  it("the projector receives the SAME transaction handle the engine commits", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const seen: unknown[] = [];
    const spy: OrderedProjector = {
      async applyEvent(tx, event) {
        seen.push(tx);
        // visible inside the transaction (the engine already locked / created the checkpoint on this handle)
        const rows = await tx`
          SELECT last_applied_sequence FROM projection_checkpoints
          WHERE projection_name = ${p.name} AND projection_version = ${p.version} AND source_stream = ${event.sourceStream}
        `;
        expect(rows).toHaveLength(1);
        expect(Number(rows[0].last_applied_sequence)).toBe(0); // not yet advanced: the advance comes AFTER the effect
      },
    };
    await apply(p, spy, orderedEvent(o, 1));
    expect(seen).toHaveLength(1);
  });

  it("a poisoned BUFFERED successor is quarantined WITHOUT undoing the events already applied in the same transaction", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p, (e) => (e.sequence === 4 ? new PoisonEventError("BAD_PAYLOAD", "bad payload at 4") : null));
    await apply(p, projector, orderedEvent(o, 1));
    for (const seq of [3, 4, 5]) await apply(p, projector, orderedEvent(o, seq));
    const r = await apply(p, projector, orderedEvent(o, 2));
    expect(r).toMatchObject({
      outcome: "APPLIED",
      appliedThrough: 3,
      drained: 1,
      streamState: "QUARANTINED",
      blockedBy: { sequence: 4, errorCode: "BAD_PAYLOAD" },
    });
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1, 2, 3]);
    expect(await bufferedSequences(p, o.stream)).toEqual([5]); // 5 waits behind the poison at 4
  });
});

describe("W4-B apply engine — ordered streams ONLY", () => {
  it("an event without a producer-owned sequence is UNSUPPORTED_ORDERING_MODEL: nothing applied, no checkpoint", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const bad of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2]) {
      const r = await apply(p, projector, orderedEvent(o, bad));
      expect(r, String(bad)).toEqual({ outcome: "UNSUPPORTED_ORDERING_MODEL" });
    }
    expect(projector.calls).toEqual([]);
    expect(await checkpoint(p, o.stream)).toBeNull();
  });

  it("a source binding cannot be defined for an unordered model", () => {
    const base = {
      sourceName: SOURCE,
      subscription: { eventType: "w4btest.x", contractMajor: 1 },
      bootstrapMode: "FROM_ZERO" as const,
      userIdOf: () => null,
    };
    for (const model of ["ARRIVAL_ORDER", "TIMESTAMP", "BACKBONE_SCAN_ORDER", "", "producer_sequence"]) {
      expect(() => defineOrderedSourceBinding({ ...base, orderingModel: model }), model).toThrow(UnsupportedOrderingModelError);
    }
    expect(() => defineOrderedSourceBinding({ ...base, orderingModel: "PRODUCER_SEQUENCE" })).not.toThrow();
  });
});

describe("W4-B apply engine — retry policy is bounded, explicit and observable", () => {
  it("a transient failure that clears within the bound is applied exactly once", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const flaky = new TestProjector(p, (_e, call) => (call < 3 ? new Error("transient") : null));
    const r = await apply(p, flaky, orderedEvent(o, 1), "FROM_ZERO", { maxAttempts: 3 });
    expect(r.outcome).toBe("APPLIED");
    expect(flaky.calls).toHaveLength(3);
    expect((await appliedEffects(db.sql, p, o.stream)).map((e) => e.sequence)).toEqual([1]);
  });

  it("a PoisonEventError is terminal: quarantined at once, the retry policy is not burned", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p, () => new PoisonEventError("UNPROCESSABLE_PAYLOAD", "never going to work"));
    const r = await apply(p, projector, orderedEvent(o, 1), "FROM_ZERO", { maxAttempts: 5 });
    expect(r).toMatchObject({ outcome: "QUARANTINED", errorCode: "UNPROCESSABLE_PAYLOAD", attempts: 1 });
    expect(projector.calls).toHaveLength(1);
  });

  it("there is NO default retry bound: a missing / invalid policy is rejected before any work", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    for (const retry of [undefined, {}, { maxAttempts: 0 }, { maxAttempts: 1.5 }, { maxAttempts: Number.POSITIVE_INFINITY }] as never[]) {
      await expect(
        applyOrderedEvent(db.sql, { projection: p, bootstrapMode: "FROM_ZERO", projector, retry, event: orderedEvent(o, 1) }),
      ).rejects.toBeInstanceOf(InvalidProjectionInputError);
    }
    expect(await checkpoint(p, o.stream)).toBeNull();
  });

  it("rejects malformed identities and events before touching the database", async () => {
    const o = newOwner();
    const projector = new TestProjector(uniqueProjection());
    await expect(apply({ name: "Bad Name", version: 1 }, projector, orderedEvent(o, 1))).rejects.toBeInstanceOf(InvalidProjectionInputError);
    await expect(apply({ name: "ok", version: 0 }, projector, orderedEvent(o, 1))).rejects.toBeInstanceOf(InvalidProjectionInputError);
    const p = uniqueProjection();
    await expect(apply(p, projector, orderedEvent(o, 1, { eventId: "not-a-uuid" }))).rejects.toBeInstanceOf(InvalidProjectionInputError);
    await expect(apply(p, projector, orderedEvent(o, 1, { userId: "nope" }))).rejects.toBeInstanceOf(InvalidProjectionInputError);
    await expect(apply(p, projector, orderedEvent(o, 1, { sourceStream: "" }))).rejects.toBeInstanceOf(InvalidProjectionInputError);
  });
});

describe("W4-B apply engine — a stream has exactly one owner", () => {
  it("an event claiming another owner for an existing stream is quarantined UNROUTABLE (no stream block, no payload)", async () => {
    const p = uniqueProjection();
    const o = newOwner();
    const projector = new TestProjector(p);
    await apply(p, projector, orderedEvent(o, 1));
    const intruder = randomUUID();
    const r = await apply(p, projector, orderedEvent(o, 2, { userId: intruder }));
    expect(r).toMatchObject({ outcome: "QUARANTINED", errorCode: "STREAM_OWNER_MISMATCH" });
    const rows = await db.sql`
      SELECT source_stream, user_id, envelope FROM projection_quarantine
      WHERE projection_name = ${p.name} AND projection_version = ${p.version}
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0].source_stream).toBeNull();
    expect(rows[0].user_id).toBeNull();
    expect(rows[0].envelope).toBeNull();
    // the real owner's stream is unaffected
    expect((await apply(p, projector, orderedEvent(o, 2))).outcome).toBe("APPLIED");
    expect((await checkpoint(p, o.stream))?.state).toBe("LIVE");
  });
});
