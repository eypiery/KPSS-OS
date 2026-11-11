/**
 * @fileoverview W4-N — the `review.item.changed` v1 OrderedProjector and the review-item replace-at-watermark snapshot attach,
 * against the real L4 schema (hermetic: embedded PGlite by default). Watermark / gap / idempotence are the apply engine's;
 * these tests prove the effect (an item's COMPLETE state replaces that item, a tombstone removes it), the poison rules and the
 * attach semantics. Expected rows are written out literally (SQL text renderings), never derived from the production mapper.
 */

import { randomUUID } from "node:crypto";
import { createEnrichedEventEnvelope, type ReviewItemLiveState, type ReviewItemState } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InvalidProjectionInputError,
  PoisonEventError,
  applyOrderedEvent,
  fenceAndPurgeUser,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";
import { createProgressReviewItemProjector } from "../projection/progress-review-item-projector.js";
import { attachProgressReviewItemSnapshot } from "../projection/progress-review-item-snapshot.js";
import { PROGRESS_REVIEW_ITEMS_SOURCE_NAME } from "../projection/progress-review-items-source.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { uniqueProjection } from "./test-support.js";

let db: TestDb;
beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

function item(userId: string, reviewItemId: string, nextReviewDate: string, over: Partial<ReviewItemLiveState> = {}): ReviewItemLiveState {
  return { userId, reviewItemId, deleted: false, refType: "konu", topicId: "mat-sayilar", wrongAnswerId: null, currentStep: 1, nextReviewDate, status: "aktif", lapseCount: 0, ...over };
}

function envelopeFor(userId: string, sequence: number, payload: ReviewItemState | Record<string, unknown>, eventId: string = randomUUID()): Record<string, unknown> {
  return createEnrichedEventEnvelope({
    eventId,
    type: "review.item.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4n-test",
    producer: "kpss-progress-api",
    payload,
    aggregateType: "learner_review_items",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4n-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
}

function streamEvent(userId: string, envelope: Record<string, unknown>, over: Partial<OrderedStreamEvent> = {}): OrderedStreamEvent {
  return {
    eventId: String(envelope.eventId),
    sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
    sourceStream: userId,
    userId,
    sequence: Number(envelope.aggregateVersion),
    occurredAt: "2026-09-08T09:00:00.000Z",
    envelope,
    ...over,
  };
}

/**
 * The learner's projected review items at `projection`, due first:
 * `id-tail date refType/status step lapses topic=<topic|NULL> wrong=<id-tail|NULL>` — every column rendered by SQL itself.
 */
async function state(projection: ProjectionIdentity, userId: string): Promise<string[]> {
  const rows = await db.sql`
    SELECT review_item_id::text AS id, to_char(next_review_date, 'YYYY-MM-DD') AS d, ref_type, status, current_step, lapse_count,
           COALESCE('"' || topic_id || '"', 'NULL') AS topic, COALESCE(right(wrong_answer_id::text, 2), 'NULL') AS wrong
    FROM learner_home_review_items WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid
    ORDER BY next_review_date, review_item_id
  `;
  return rows.map(
    (r) =>
      `${String(r.id).slice(-2)} ${String(r.d)} ${String(r.ref_type)}/${String(r.status)} ${Number(r.current_step)} ${Number(r.lapse_count)} topic=${String(r.topic)} wrong=${String(r.wrong)}`,
  );
}

function direct(projection: ProjectionIdentity, event: OrderedStreamEvent): Promise<unknown> {
  return db.sql.begin((tx) => createProgressReviewItemProjector(projection).applyEvent(tx, event));
}

const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

describe("progress review-item projector", () => {
  it("writes the item, mapping every field of the closed live state (unknown owner strings and an empty topic kept verbatim)", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, item(userId, hex(0xa1), "2026-09-07", { refType: "yanlis", wrongAnswerId: hex(0x1f), currentStep: 30, lapseCount: 32767 }))));
    await direct(projection, streamEvent(userId, envelopeFor(userId, 2, item(userId, hex(0xa2), "2026-09-07", { refType: "gelecek_tur", status: "yeni_durum", topicId: "" }))));
    await direct(projection, streamEvent(userId, envelopeFor(userId, 3, item(userId, hex(0xa3), "2026-09-01", { topicId: null, status: "donduruldu", currentStep: 7, lapseCount: 2 }))));
    expect(await state(projection, userId)).toEqual([
      "a3 2026-09-01 konu/donduruldu 7 2 topic=NULL wrong=NULL",
      "a1 2026-09-07 yanlis/aktif 30 32767 topic=\"mat-sayilar\" wrong=1f",
      "a2 2026-09-07 gelecek_tur/yeni_durum 1 0 topic=\"\" wrong=NULL",
    ]);
  });

  it("a later event for the same item REPLACES it (every field changes)", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const id = hex(0xb1);
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, item(userId, id, "2026-09-07", { wrongAnswerId: hex(0x2e) }))));
    await direct(
      projection,
      streamEvent(userId, envelopeFor(userId, 2, item(userId, id, "2026-09-14", { refType: "yanlis", topicId: null, wrongAnswerId: null, currentStep: 7, status: "kalici", lapseCount: 1 }))),
    );
    expect(await state(projection, userId)).toEqual(["b1 2026-09-14 yanlis/kalici 7 1 topic=NULL wrong=NULL"]);
  });

  it("a TOMBSTONE removes the item; a tombstone for an item this store does not hold is a no-op; other items, versions and learners are untouched", async () => {
    const v1 = uniqueProjection(1);
    const v2 = { ...v1, version: 2 };
    const userId = randomUUID();
    const other = randomUUID();
    const [i1, i2] = [hex(0xc1), hex(0xc2)];
    await direct(v1, streamEvent(userId, envelopeFor(userId, 1, item(userId, i1, "2026-09-07"))));
    await direct(v1, streamEvent(userId, envelopeFor(userId, 2, item(userId, i2, "2026-09-08"))));
    await direct(v2, streamEvent(userId, envelopeFor(userId, 1, item(userId, i1, "2026-09-07"))));
    await direct(v1, streamEvent(other, envelopeFor(other, 1, item(other, i1, "2026-09-07"))));

    await direct(v1, streamEvent(userId, envelopeFor(userId, 3, { userId, reviewItemId: i1, deleted: true })));
    expect(await state(v1, userId)).toEqual(["c2 2026-09-08 konu/aktif 1 0 topic=\"mat-sayilar\" wrong=NULL"]);
    await direct(v1, streamEvent(userId, envelopeFor(userId, 4, { userId, reviewItemId: hex(0xcf), deleted: true })));
    expect(await state(v1, userId)).toHaveLength(1);
    expect(await state(v2, userId)).toEqual(["c1 2026-09-07 konu/aktif 1 0 topic=\"mat-sayilar\" wrong=NULL"]);
    expect(await state(v1, other)).toEqual(["c1 2026-09-07 konu/aktif 1 0 topic=\"mat-sayilar\" wrong=NULL"]);
  });

  it("rejects invalid envelopes, mismatches and unstorable values as poison, writing nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const good = envelopeFor(userId, 1, item(userId, hex(0xd1), "2026-09-07"));
    const payload = good.payload as ReviewItemLiveState;
    const cases: Array<[string, OrderedStreamEvent, string]> = [
      ["not an envelope", streamEvent(userId, good, { envelope: { synthetic: true } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["wrong type", streamEvent(userId, { ...good, type: "study.session.changed" }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["wrong aggregate type", streamEvent(userId, { ...good, aggregateType: "learner_study_sessions" }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["undeclared field (closed object)", streamEvent(userId, { ...good, payload: { ...payload, easeFactor: 2.5 } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["tombstone carrying live fields", streamEvent(userId, { ...good, payload: { userId, reviewItemId: hex(0xd1), deleted: true, status: "aktif" } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["live state without fields", streamEvent(userId, { ...good, payload: { userId, reviewItemId: hex(0xd1), deleted: false } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["step off the ladder", streamEvent(userId, { ...good, payload: { ...payload, currentStep: 2 } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["empty status", streamEvent(userId, { ...good, payload: { ...payload, status: "" } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["refType over 24", streamEvent(userId, { ...good, payload: { ...payload, refType: "r".repeat(25) } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["negative lapses", streamEvent(userId, { ...good, payload: { ...payload, lapseCount: -1 } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["not a calendar date", streamEvent(userId, { ...good, payload: { ...payload, nextReviewDate: "2026-02-30" } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["wrongAnswerId not a uuid", streamEvent(userId, { ...good, payload: { ...payload, wrongAnswerId: "x" } }), "REVIEW_ITEM_INVALID_ENVELOPE"],
      ["other owner", streamEvent(userId, good, { userId: randomUUID() }), "REVIEW_ITEM_EVENT_MISMATCH"],
      ["null owner", streamEvent(userId, good, { userId: null }), "REVIEW_ITEM_EVENT_MISMATCH"],
      ["sequence differs", streamEvent(userId, good, { sequence: 2 }), "REVIEW_ITEM_EVENT_MISMATCH"],
      ["different event id", streamEvent(userId, good, { eventId: randomUUID() }), "REVIEW_ITEM_EVENT_MISMATCH"],
      ["aggregateId mismatch", streamEvent(userId, { ...good, aggregateId: randomUUID() }), "REVIEW_ITEM_EVENT_MISMATCH"],
      ["payload userId mismatch", streamEvent(userId, { ...good, payload: { ...payload, userId: randomUUID() } }), "REVIEW_ITEM_EVENT_MISMATCH"],
      ["tombstone of another learner", streamEvent(userId, { ...good, payload: { userId: randomUUID(), reviewItemId: hex(0xd1), deleted: true } }), "REVIEW_ITEM_EVENT_MISMATCH"],
      ["year 0000 date", streamEvent(userId, { ...good, payload: { ...payload, nextReviewDate: "0000-01-01" } }), "REVIEW_ITEM_UNSTORABLE_VALUE"],
      ["NUL in the topic", streamEvent(userId, { ...good, payload: { ...payload, topicId: "a\u0000b" } }), "REVIEW_ITEM_UNSTORABLE_VALUE"],
      ["NUL in the status", streamEvent(userId, { ...good, payload: { ...payload, status: "\u0000" } }), "REVIEW_ITEM_UNSTORABLE_VALUE"],
    ];
    for (const [label, event, code] of cases) {
      const err = await direct(projection, event).then(() => null, (e: unknown) => e);
      expect(err, label).toBeInstanceOf(PoisonEventError);
      expect((err as PoisonEventError).code, label).toBe(code);
    }
    expect(await state(projection, userId)).toEqual([]);
  });

  it("matches ids case-insensitively and stores them canonical lower-case (a tombstone in upper case still removes the item)", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const reviewItemId = "00000000-0000-4000-8000-0000000000EA";
    const eventId = randomUUID();
    await direct(
      projection,
      streamEvent(userId, envelopeFor(userId.toUpperCase(), 1, item(userId.toUpperCase(), reviewItemId, "2026-09-07", { wrongAnswerId: "00000000-0000-4000-8000-0000000000FB" }), eventId.toUpperCase()), { eventId }),
    );
    const [row] = await db.sql`SELECT review_item_id::text AS id, wrong_answer_id::text AS w FROM learner_home_review_items WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid`;
    expect([String(row.id), String(row.w)]).toEqual(["00000000-0000-4000-8000-0000000000ea", "00000000-0000-4000-8000-0000000000fb"]);
    await direct(projection, streamEvent(userId, envelopeFor(userId, 2, { userId: userId.toUpperCase(), reviewItemId, deleted: true })));
    expect(await state(projection, userId)).toEqual([]);
  });

  it("through the engine: SNAPSHOT_REQUIRED buffers while WARMING, quarantines a poison item, and a rollback persists nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const buffered = await applyOrderedEvent(db.sql, {
      projection,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      projector: createProgressReviewItemProjector(projection),
      retry: { maxAttempts: 1 },
      event: streamEvent(userId, envelopeFor(userId, 1, item(userId, hex(0xe1), "2026-09-07"))),
    });
    expect(buffered).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await state(projection, userId)).toEqual([]);

    const live = uniqueProjection();
    const bad = envelopeFor(userId, 1, item(userId, hex(0xe2), "0000-01-01"));
    const quarantined = await applyOrderedEvent(db.sql, { projection: live, bootstrapMode: "FROM_ZERO", projector: createProgressReviewItemProjector(live), retry: { maxAttempts: 1 }, event: streamEvent(userId, bad) });
    expect(quarantined).toMatchObject({ outcome: "QUARANTINED", errorCode: "REVIEW_ITEM_UNSTORABLE_VALUE" });

    const err = await db.sql
      .begin(async (tx) => {
        await createProgressReviewItemProjector(projection).applyEvent(tx, streamEvent(userId, envelopeFor(userId, 1, item(userId, hex(0xe3), "2026-09-07"))));
        throw new Error("boom after the effect");
      })
      .then(() => null, (e: unknown) => e);
    expect((err as Error).message).toBe("boom after the effect");
    expect(await state(projection, userId)).toEqual([]);
  });
});

describe("review-item snapshot attach (replace at watermark)", () => {
  const base = (projection: ProjectionIdentity, userId: string, watermark: number, reviewItems: ReviewItemLiveState[]) => ({
    projection,
    sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
    userId,
    bootstrapMode: "SNAPSHOT_REQUIRED" as const,
    watermark,
    reviewItems,
    retry: { maxAttempts: 1 },
  });

  it("replaces the learner's whole review-item state at W and drains the buffered tail above W (a tombstone included); events <= W become duplicates", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const [i1, i2, i3, stale] = [hex(0xf1), hex(0xf2), hex(0xf3), hex(0xf9)];
    const projector = createProgressReviewItemProjector(projection);
    const apply = (sequence: number, payload: ReviewItemState) =>
      applyOrderedEvent(db.sql, { projection, bootstrapMode: "SNAPSHOT_REQUIRED", projector, retry: { maxAttempts: 1 }, event: streamEvent(userId, envelopeFor(userId, sequence, payload)) });
    // a row of an older life of this learner at this version is replaced by the snapshot, not merged
    await db.sql.begin((tx) => projector.applyEvent(tx, streamEvent(userId, envelopeFor(userId, 1, item(userId, stale, "2026-01-01")))));
    expect(await apply(2, item(userId, i1, "2026-09-07", { lapseCount: 9 }))).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await apply(4, item(userId, i3, "2026-09-09", { currentStep: 14 }))).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await apply(5, { userId, reviewItemId: i2, deleted: true })).toMatchObject({ outcome: "BUFFERED_WARMING" });

    const outcome = await attachProgressReviewItemSnapshot(db.sql, base(projection, userId, 3, [item(userId, i1, "2026-09-07", { currentStep: 3 }), item(userId, i2, "2026-09-08")]));
    expect(outcome).toMatchObject({ outcome: "ATTACHED", watermark: 3, appliedThrough: 5, drained: 2, streamState: "LIVE" });
    expect(await state(projection, userId)).toEqual([
      "f1 2026-09-07 konu/aktif 3 0 topic=\"mat-sayilar\" wrong=NULL",
      "f3 2026-09-09 konu/aktif 14 0 topic=\"mat-sayilar\" wrong=NULL",
    ]);
    expect(await apply(3, item(userId, i1, "2026-12-31"))).toMatchObject({ outcome: "DUPLICATE" });
  });

  it("an empty snapshot is a valid baseline (no items): it clears the learner's rows and goes LIVE", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, item(userId, hex(0x101), "2026-09-07"))));
    expect(await attachProgressReviewItemSnapshot(db.sql, base(projection, userId, 0, []))).toMatchObject({ outcome: "ATTACHED", streamState: "LIVE" });
    expect(await state(projection, userId)).toEqual([]);
  });

  it("refuses an invalid snapshot before any write: foreign learner, a tombstone, invalid item, duplicate item, unstorable value, non-UUID learner", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const id = hex(0x111);
    const bad: Array<[string, ReviewItemLiveState[]]> = [
      ["foreign learner", [item(randomUUID(), id, "2026-09-07")]],
      ["a tombstone", [{ userId, reviewItemId: id, deleted: true } as unknown as ReviewItemLiveState]],
      ["invalid item", [{ ...item(userId, id, "2026-09-07"), currentStep: 5 as 1 }]],
      ["undeclared field", [{ ...item(userId, id, "2026-09-07"), easeFactor: 2 } as unknown as ReviewItemLiveState]],
      ["duplicate item", [item(userId, id, "2026-09-07"), item(userId, id.toUpperCase(), "2026-09-08")]],
      ["unstorable date", [item(userId, id, "0000-01-01")]],
      ["unstorable text", [item(userId, id, "2026-09-07", { refType: "\u0000" })]],
    ];
    for (const [label, items] of bad) {
      await expect(attachProgressReviewItemSnapshot(db.sql, base(projection, userId, 1, items)), label).rejects.toBeInstanceOf(InvalidProjectionInputError);
    }
    await expect(attachProgressReviewItemSnapshot(db.sql, base(projection, "nope", 1, []))).rejects.toBeInstanceOf(InvalidProjectionInputError);
    const cp = await db.sql`SELECT count(*)::int AS n FROM projection_checkpoints WHERE projection_name = ${projection.name}`;
    expect(Number(cp[0].n)).toBe(0);
  });

  it("is all-or-nothing: a failure just before COMMIT leaves neither rows nor a checkpoint", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const err = await attachProgressReviewItemSnapshot(db.sql, {
      ...base(projection, userId, 2, [item(userId, hex(0x121), "2026-09-07")]),
      hooks: {
        beforeCommit: () => {
          throw new Error("crash before commit");
        },
      },
    }).then(() => null, (e: unknown) => e);
    expect((err as Error).message).toBe("crash before commit");
    expect(await state(projection, userId)).toEqual([]);
    const cp = await db.sql`SELECT count(*)::int AS n FROM projection_checkpoints WHERE projection_name = ${projection.name}`;
    expect(Number(cp[0].n)).toBe(0);
  });

  it("a purged (fenced) learner: the purge removes the review-item rows, and a later attach is FENCED and writes nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await attachProgressReviewItemSnapshot(db.sql, base(projection, userId, 1, [item(userId, hex(0x131), "2026-09-07")]));
    expect(await state(projection, userId)).toHaveLength(1);
    await fenceAndPurgeUser(db.sql, userId);
    expect(await state(projection, userId)).toEqual([]);
    expect(await attachProgressReviewItemSnapshot(db.sql, base(projection, userId, 2, [item(userId, hex(0x131), "2026-09-07")]))).toEqual({ outcome: "FENCED" });
    expect(await state(projection, userId)).toEqual([]);
  });
});
