/**
 * @fileoverview W4-B — backbone consumption into the L4 store: ACK STRICTLY AFTER the L4 commit,
 * the three crash windows, unroutable / unordered poison, redelivery and out-of-order scan order.
 * L4 and the backbone are two DIFFERENT databases (no distributed transaction between them).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  BackboneReader,
  InvalidProjectionInputError,
  PoisonEventError,
  consumeBatchOnce,
  type BoundSource,
  type ConsumerFailpoints,
  type ProjectionIdentity,
} from "../index.js";
import { createTestBackboneDatabase, createTestL4Database, type TestDb } from "./test-db.js";
import {
  SOURCE,
  TestProjector,
  appliedEffects,
  createTestEffectTable,
  hasReceipt,
  newOwner,
  publish,
  receiptCount,
  shuffled,
  testBinding,
  testEnvelope,
  uniqueConsumer,
  uniqueEventType,
  uniqueProjection,
  type FailureRule,
} from "./test-support.js";

let l4: TestDb;
let bb: TestDb;
const retry1 = { maxAttempts: 1 };

beforeAll(async () => {
  l4 = await createTestL4Database();
  bb = await createTestBackboneDatabase();
  await createTestEffectTable(l4.sql);
});
afterAll(async () => {
  await l4?.close();
  await bb?.close();
});

interface Ctx {
  projection: ProjectionIdentity;
  consumer: string;
  eventType: string;
  reader: BackboneReader;
  projector: TestProjector;
  sources: BoundSource[];
}

function ctx(failureRule?: FailureRule, mode: "FROM_ZERO" | "SNAPSHOT_REQUIRED" = "FROM_ZERO"): Ctx {
  const projection = uniqueProjection();
  const consumer = uniqueConsumer();
  const eventType = uniqueEventType();
  const projector = new TestProjector(projection, failureRule);
  return {
    projection,
    consumer,
    eventType,
    reader: new BackboneReader(bb.sql, consumer),
    projector,
    sources: [{ binding: testBinding(mode, SOURCE, eventType), projector }],
  };
}

function pass(c: Ctx, failpoints?: ConsumerFailpoints, batchSize = 100) {
  return consumeBatchOnce({ reader: c.reader, l4: l4.sql, projection: c.projection, sources: c.sources, retry: retry1, batchSize, failpoints });
}

async function cpOf(c: Ctx, stream: string) {
  const [r] = await l4.sql`
    SELECT last_applied_sequence, stream_state FROM projection_checkpoints
    WHERE projection_name = ${c.projection.name} AND projection_version = ${c.projection.version} AND source_stream = ${stream}
  `;
  return r ? { last: Number(r.last_applied_sequence), state: String(r.stream_state) } : null;
}
async function quarantineRows(c: Ctx) {
  return l4.sql`SELECT event_id, error_code, state, attempt_count FROM projection_quarantine WHERE projection_name = ${c.projection.name} AND projection_version = ${c.projection.version}`;
}

describe("W4-B consumer — read, apply, then ack", () => {
  it("applies a stream in order and acks every event only after its L4 commit", async () => {
    const c = ctx();
    const o = newOwner();
    const ids: string[] = [];
    // explicit, strictly increasing publish times: PGlite's clock is millisecond-resolution, so ties would
    // fall back to the (random) event_id scan order and legitimately reorder delivery
    for (const s of [1, 2, 3]) ids.push(await publish(bb.sql, testEnvelope(o, s, { type: c.eventType }), `2026-09-08T09:00:0${s}Z`));
    const r = await pass(c);
    expect(r).toMatchObject({ fetched: 3, acked: 3, byOutcome: { APPLIED: 3 } });
    expect((await appliedEffects(l4.sql, c.projection, o.stream)).map((e) => e.sequence)).toEqual([1, 2, 3]);
    expect(await receiptCount(bb.sql, c.consumer)).toBe(3);
    for (const id of ids) expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(true);
    // nothing left to deliver
    expect(await pass(c)).toMatchObject({ fetched: 0, acked: 0 });
  });

  it("the ack for each event is written AFTER the L4 effect is already committed and visible", async () => {
    const c = ctx();
    const o = newOwner();
    await publish(bb.sql, testEnvelope(o, 1, { type: c.eventType }));
    let l4VisibleAtAckTime: number | null = null;
    let receiptAtAckTime: boolean | null = null;
    const id = (await bb.sql`SELECT event_id FROM event_backbone.messages WHERE event_type = ${c.eventType}`)[0].event_id as string;
    await pass(c, {
      afterL4CommitBeforeAck: async () => {
        // from a DIFFERENT connection / transaction: the effect is committed, the receipt is not there yet
        l4VisibleAtAckTime = (await appliedEffects(l4.sql, c.projection, o.stream)).length;
        receiptAtAckTime = await hasReceipt(bb.sql, c.consumer, id);
      },
    });
    expect(l4VisibleAtAckTime).toBe(1);
    expect(receiptAtAckTime).toBe(false);
    expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(true);
  });

  it("converges to the same state however the backbone scan order interleaves the sequences", async () => {
    for (const seed of [2, 3, 7]) {
      const c = ctx();
      const o = newOwner();
      const order = shuffled([1, 2, 3, 4, 5], seed);
      let t = 0;
      for (const s of order) await publish(bb.sql, testEnvelope(o, s, { type: c.eventType }), `2026-09-08T09:00:${String(t++).padStart(2, "0")}Z`);
      await pass(c);
      expect((await appliedEffects(l4.sql, c.projection, o.stream)).map((e) => e.sequence), `seed ${seed}`).toEqual([1, 2, 3, 4, 5]);
      expect(await cpOf(c, o.stream)).toEqual({ last: 5, state: "LIVE" });
      expect(await receiptCount(bb.sql, c.consumer)).toBe(5);
    }
  });

  it("a gap is buffered and ACKED (the buffer is durable in L4), the stream pauses, and healing needs no redelivery", async () => {
    const c = ctx();
    const o = newOwner();
    await publish(bb.sql, testEnvelope(o, 1, { type: c.eventType }), "2026-09-08T09:00:00Z");
    await publish(bb.sql, testEnvelope(o, 3, { type: c.eventType }), "2026-09-08T09:00:01Z");
    const r1 = await pass(c);
    expect(r1.byOutcome).toMatchObject({ APPLIED: 1, BUFFERED_GAP: 1 });
    expect(r1.acked).toBe(2); // 3 is safely in the L4 gap buffer
    expect(await cpOf(c, o.stream)).toEqual({ last: 1, state: "GAP" });
    await publish(bb.sql, testEnvelope(o, 2, { type: c.eventType }), "2026-09-08T09:00:02Z");
    await pass(c);
    expect((await appliedEffects(l4.sql, c.projection, o.stream)).map((e) => e.sequence)).toEqual([1, 2, 3]);
    expect(await cpOf(c, o.stream)).toEqual({ last: 3, state: "LIVE" });
  });

  it("SNAPSHOT_REQUIRED sources warm: events are buffered + acked, nothing is applied until a baseline attaches", async () => {
    const c = ctx(undefined, "SNAPSHOT_REQUIRED");
    const o = newOwner();
    for (const s of [4, 5]) await publish(bb.sql, testEnvelope(o, s, { type: c.eventType }));
    const r = await pass(c);
    expect(r.byOutcome).toEqual({ BUFFERED_WARMING: 2 });
    expect(r.acked).toBe(2);
    expect(await appliedEffects(l4.sql, c.projection, o.stream)).toEqual([]);
    expect(await cpOf(c, o.stream)).toEqual({ last: 0, state: "WARMING" });
  });
});

describe("W4-B consumer — crash windows (ack is never ahead of the L4 commit)", () => {
  it("window A: a crash BEFORE the L4 commit leaves no effect and no receipt; redelivery applies exactly once", async () => {
    const c = ctx();
    const o = newOwner();
    const id = await publish(bb.sql, testEnvelope(o, 1, { type: c.eventType }));
    await expect(
      pass(c, {
        beforeL4Commit: () => {
          throw new Error("crash before the L4 commit");
        },
      }),
    ).rejects.toThrow(/crash before the L4 commit/);
    expect(await appliedEffects(l4.sql, c.projection, o.stream)).toEqual([]);
    expect(await cpOf(c, o.stream)).toBeNull();
    expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(false);
    // redelivery
    expect(await pass(c)).toMatchObject({ fetched: 1, acked: 1, byOutcome: { APPLIED: 1 } });
    expect((await appliedEffects(l4.sql, c.projection, o.stream)).map((e) => e.sequence)).toEqual([1]);
  });

  it("window B: a crash AFTER the L4 commit but BEFORE the ack redelivers; the checkpoint absorbs it (no double effect)", async () => {
    const c = ctx();
    const o = newOwner();
    const id = await publish(bb.sql, testEnvelope(o, 1, { type: c.eventType }));
    await expect(
      pass(c, {
        afterL4CommitBeforeAck: () => {
          throw new Error("crash after commit, before ack");
        },
      }),
    ).rejects.toThrow(/crash after commit/);
    expect((await appliedEffects(l4.sql, c.projection, o.stream)).map((e) => e.sequence)).toEqual([1]); // committed
    expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(false); // not acked
    // the transport redelivers; the natural idempotency (seq <= last_applied) absorbs it, then it is acked
    const again = await pass(c);
    expect(again).toMatchObject({ fetched: 1, acked: 1, byOutcome: { DUPLICATE: 1 } });
    expect((await appliedEffects(l4.sql, c.projection, o.stream)).map((e) => e.sequence)).toEqual([1]); // still exactly once
    expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(true);
  });

  it("window C: a crash after a QUARANTINE commit, before the ack, redelivers into ALREADY_QUARANTINED (no duplicate row)", async () => {
    const c = ctx(() => new PoisonEventError("BAD", "unprocessable"));
    const o = newOwner();
    const id = await publish(bb.sql, testEnvelope(o, 1, { type: c.eventType }));
    await expect(
      pass(c, {
        afterL4CommitBeforeAck: () => {
          throw new Error("crash after quarantine commit");
        },
      }),
    ).rejects.toThrow(/crash after quarantine commit/);
    expect(await quarantineRows(c)).toHaveLength(1);
    expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(false);
    const callsBefore = c.projector.calls.length;
    const again = await pass(c);
    expect(again).toMatchObject({ fetched: 1, acked: 1, byOutcome: { ALREADY_QUARANTINED: 1 } });
    expect(await quarantineRows(c)).toHaveLength(1); // idempotent
    expect(c.projector.calls.length).toBe(callsBefore); // the projector is not re-run
    expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(true);
  });

  it("a crash mid-batch leaves the already-completed events acked and the rest to redeliver", async () => {
    const c = ctx();
    const o = newOwner();
    const ids: string[] = [];
    let t = 0;
    for (const s of [1, 2, 3]) ids.push(await publish(bb.sql, testEnvelope(o, s, { type: c.eventType }), `2026-09-08T09:00:0${t++}Z`));
    let n = 0;
    await expect(
      pass(c, {
        beforeL4Commit: () => {
          n += 1;
          if (n === 2) throw new Error("crash on the second event");
        },
      }),
    ).rejects.toThrow(/second event/);
    expect(await hasReceipt(bb.sql, c.consumer, ids[0])).toBe(true);
    expect(await hasReceipt(bb.sql, c.consumer, ids[1])).toBe(false);
    expect(await hasReceipt(bb.sql, c.consumer, ids[2])).toBe(false);
    await pass(c);
    expect((await appliedEffects(l4.sql, c.projection, o.stream)).map((e) => e.sequence)).toEqual([1, 2, 3]);
    expect(await receiptCount(bb.sql, c.consumer)).toBe(3);
  });

  it("an ack is NEVER written for an event whose L4 transaction rolled back (projector error inside a poisoned retry bound is committed, a crash is not)", async () => {
    const c = ctx();
    const o = newOwner();
    const id = await publish(bb.sql, testEnvelope(o, 1, { type: c.eventType }));
    await expect(
      pass(c, {
        beforeL4Commit: () => {
          throw new Error("rollback");
        },
      }),
    ).rejects.toThrow();
    expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(false);
  });
});

describe("W4-B consumer — receipts are not authority", () => {
  it("a message acked at the transport but never applied is NOT silently healed: the gap stays visible in L4", async () => {
    const c = ctx();
    const o = newOwner();
    await publish(bb.sql, testEnvelope(o, 1, { type: c.eventType }), "2026-09-08T09:00:00Z");
    const lost = await publish(bb.sql, testEnvelope(o, 2, { type: c.eventType }), "2026-09-08T09:00:01Z");
    await publish(bb.sql, testEnvelope(o, 3, { type: c.eventType }), "2026-09-08T09:00:02Z");
    await c.reader.ack(lost); // the transport believes it was consumed — L4 never saw it
    await pass(c);
    // the projection does NOT trust the receipt: it applied only what it can prove and reports the gap
    expect((await appliedEffects(l4.sql, c.projection, o.stream)).map((e) => e.sequence)).toEqual([1]);
    expect(await cpOf(c, o.stream)).toEqual({ last: 1, state: "GAP" });
  });
});

describe("W4-B consumer — poison and unordered input never block the transport", () => {
  it("an invalid envelope is quarantined BY EVENT ID, acked, and does not block the next message", async () => {
    const c = ctx();
    const o = newOwner();
    const badId = randomUUID(); // random: the live backbone DB persists across runs
    await bb.sql`
      INSERT INTO event_backbone.messages (event_id, event_type, contract_version, producer, envelope, envelope_hash, published_at)
      VALUES (${badId}::uuid, ${c.eventType}, '1.0.0', 'w4b-test-producer', ${bb.sql.json({ definitely: "not an envelope", secret: "s3cr3t-value" } as never)}::jsonb, 'h', '2026-09-08T09:00:00Z')
    `;
    await publish(bb.sql, testEnvelope(o, 1, { type: c.eventType }), "2026-09-08T09:00:01Z");
    const r = await pass(c);
    expect(r.byOutcome).toEqual({ QUARANTINED_UNROUTABLE: 1, APPLIED: 1 });
    expect(r.acked).toBe(2);
    const rows = await quarantineRows(c);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ error_code: "INVALID_ENVELOPE", state: "QUARANTINED" });
    const [full] = await l4.sql`SELECT source_stream, user_id, envelope, error_message FROM projection_quarantine WHERE event_id = ${badId}::uuid AND projection_name = ${c.projection.name}`;
    expect(full.source_stream).toBeNull();
    expect(full.user_id).toBeNull();
    expect(full.envelope).toBeNull(); // no payload persisted for unroutable poison
    expect(String(full.error_message)).not.toContain("s3cr3t-value");
    expect(await hasReceipt(bb.sql, c.consumer, badId)).toBe(true);
  });

  it("an event whose transport id disagrees with its envelope id is unroutable (ENVELOPE_ID_MISMATCH)", async () => {
    const c = ctx();
    const o = newOwner();
    const env = testEnvelope(o, 1, { type: c.eventType });
    const transportId = randomUUID();
    await bb.sql`
      INSERT INTO event_backbone.messages (event_id, event_type, contract_version, producer, envelope, envelope_hash)
      VALUES (${transportId}::uuid, ${c.eventType}, '1.0.0', 'w4b-test-producer', ${bb.sql.json(env as never)}::jsonb, 'h')
    `;
    const r = await pass(c);
    expect(r.byOutcome).toEqual({ QUARANTINED_UNROUTABLE: 1 });
    expect((await quarantineRows(c))[0]).toMatchObject({ error_code: "ENVELOPE_ID_MISMATCH" });
    expect(await appliedEffects(l4.sql, c.projection, o.stream)).toEqual([]);
  });

  it("an envelope with an untrusted owner is unroutable (UNTRUSTED_STREAM_IDENTITY) — never applied to a guessed user", async () => {
    const c = ctx();
    const o = newOwner();
    const env = testEnvelope(o, 1, { type: c.eventType });
    (env.payload as Record<string, unknown>).userId = "not-a-uuid";
    await publish(bb.sql, env);
    const r = await pass(c);
    expect(r.byOutcome).toEqual({ QUARANTINED_UNROUTABLE: 1 });
    expect((await quarantineRows(c))[0]).toMatchObject({ error_code: "UNTRUSTED_STREAM_IDENTITY" });
  });

  it("an event with NO producer sequence is UNSUPPORTED_ORDERING_MODEL: quarantined by id + acked, never applied", async () => {
    const c = ctx();
    const o = newOwner();
    const id = await publish(bb.sql, testEnvelope(o, undefined, { type: c.eventType }));
    const r = await pass(c);
    expect(r.byOutcome).toEqual({ QUARANTINED_UNROUTABLE: 1 });
    expect((await quarantineRows(c))[0]).toMatchObject({ error_code: "UNSUPPORTED_ORDERING_MODEL" });
    expect(c.projector.calls).toEqual([]);
    expect(await cpOf(c, o.stream)).toBeNull();
    expect(await hasReceipt(bb.sql, c.consumer, id)).toBe(true);
  });

  it("poison at N blocks ONLY that stream; the transport keeps draining and the other stream stays live", async () => {
    const a = newOwner();
    const b = newOwner();
    const c = ctx((e) => (e.sourceStream === a.stream && e.sequence === 2 ? new PoisonEventError("BAD", "poison") : null));
    let t = 0;
    for (const s of [1, 2, 3]) await publish(bb.sql, testEnvelope(a, s, { type: c.eventType }), `2026-09-08T09:00:0${t++}Z`);
    for (const s of [1, 2, 3]) await publish(bb.sql, testEnvelope(b, s, { type: c.eventType }), `2026-09-08T09:00:0${t++}Z`);
    const r = await pass(c);
    expect(r.acked).toBe(6); // the poisoned stream does NOT head-of-line block the transport
    expect(await cpOf(c, a.stream)).toEqual({ last: 1, state: "QUARANTINED" });
    expect(await cpOf(c, b.stream)).toEqual({ last: 3, state: "LIVE" });
    expect((await appliedEffects(l4.sql, c.projection, a.stream)).map((e) => e.sequence)).toEqual([1]);
  });
});

describe("W4-B consumer — explicit scope only", () => {
  it("a consume pass requires at least one bound source and a valid retry policy", async () => {
    const c = ctx();
    await expect(consumeBatchOnce({ reader: c.reader, l4: l4.sql, projection: c.projection, sources: [], retry: retry1, batchSize: 10 })).rejects.toBeInstanceOf(InvalidProjectionInputError);
    await expect(consumeBatchOnce({ reader: c.reader, l4: l4.sql, projection: c.projection, sources: c.sources, retry: {} as never, batchSize: 10 })).rejects.toBeInstanceOf(InvalidProjectionInputError);
  });

  it("messages of an unsubscribed type are never fetched, applied, quarantined or acked", async () => {
    const c = ctx();
    const o = newOwner();
    const foreign = await publish(bb.sql, testEnvelope(o, 1, { type: uniqueEventType() }));
    const r = await pass(c);
    expect(r).toMatchObject({ fetched: 0, acked: 0 });
    expect(await hasReceipt(bb.sql, c.consumer, foreign)).toBe(false);
    expect(await quarantineRows(c)).toHaveLength(0);
  });

  it("two projection versions consume the same events independently (isolation by version)", async () => {
    const eventType = uniqueEventType();
    const o = newOwner();
    await publish(bb.sql, testEnvelope(o, 1, { type: eventType }));
    await publish(bb.sql, testEnvelope(o, 2, { type: eventType }));
    const v1: ProjectionIdentity = { name: uniqueProjection().name, version: 1 };
    const v2: ProjectionIdentity = { name: v1.name, version: 2 };
    for (const projection of [v1, v2]) {
      const projector = new TestProjector(projection);
      await consumeBatchOnce({
        reader: new BackboneReader(bb.sql, uniqueConsumer()), // each version has its own consumer receipts
        l4: l4.sql,
        projection,
        sources: [{ binding: testBinding("FROM_ZERO", SOURCE, eventType), projector }],
        retry: retry1,
        batchSize: 10,
      });
    }
    expect((await appliedEffects(l4.sql, v1, o.stream)).map((e) => e.sequence)).toEqual([1, 2]);
    expect((await appliedEffects(l4.sql, v2, o.stream)).map((e) => e.sequence)).toEqual([1, 2]);
  });
});
