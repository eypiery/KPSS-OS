/**
 * @fileoverview W4-N — the `insight.changed` v1 OrderedProjector and the insight replace-at-watermark snapshot attach, against the
 * real L4 schema (hermetic: embedded PGlite by default). Watermark / gap / idempotence are the apply engine's; these tests prove
 * the effect (an insight's COMPLETE state replaces that insight; a TOMBSTONE deletes it — W4-N §6), the poison rules and the attach
 * semantics. Expected rows are written out literally (SQL text renderings), never derived from the production mapper.
 */

import { randomUUID } from "node:crypto";
import { createEnrichedEventEnvelope, type InsightLiveState } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InvalidProjectionInputError,
  PoisonEventError,
  applyOrderedEvent,
  fenceAndPurgeUser,
  type OrderedStreamEvent,
  type ProjectionIdentity,
} from "../index.js";
import { createAnalyticsInsightProjector } from "../projection/analytics-insight-projector.js";
import { attachAnalyticsInsightSnapshot } from "../projection/analytics-insight-snapshot.js";
import { ANALYTICS_INSIGHTS_SOURCE_NAME } from "../projection/analytics-insights-source.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { uniqueProjection } from "./test-support.js";

let db: TestDb;
beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

function insight(userId: string, insightId: string, createdAt: string, over: Partial<InsightLiveState> = {}): InsightLiveState {
  return {
    userId,
    insightId,
    deleted: false,
    type: "zayif_konu",
    severity: "uyari",
    status: "aktif",
    title: "Sayılar zayıf",
    body: "Son 3 oturumda başarı %40 altında.",
    subjectId: "matematik",
    topicId: "mat-sayilar",
    createdAt,
    ...over,
  };
}

function envelopeFor(userId: string, sequence: number, payload: InsightLiveState | Record<string, unknown>, eventId: string = randomUUID()): Record<string, unknown> {
  return createEnrichedEventEnvelope({
    eventId,
    type: "insight.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4n-test",
    producer: "kpss-analytics-api",
    payload,
    aggregateType: "learner_insights",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4n-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
}

function streamEvent(userId: string, envelope: Record<string, unknown>, over: Partial<OrderedStreamEvent> = {}): OrderedStreamEvent {
  return {
    eventId: String(envelope.eventId),
    sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME,
    sourceStream: userId,
    userId,
    sequence: Number(envelope.aggregateVersion),
    occurredAt: "2026-09-08T09:00:00.000Z",
    envelope,
    ...over,
  };
}

/**
 * The learner's projected insights at `projection`, newest first:
 * `id-tail createdAt(UTC, µs) type/severity/status subject|topic "title" body-length` — every column rendered by SQL itself.
 */
async function state(projection: ProjectionIdentity, userId: string): Promise<string[]> {
  const rows = await db.sql`
    SELECT insight_id::text AS id, to_char(insight_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS c,
           insight_type, severity, status, COALESCE(subject_id, 'NULL') AS s, COALESCE(topic_id, 'NULL') AS t, title, char_length(body) AS bl
    FROM learner_home_insights WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid
    ORDER BY insight_created_at DESC, insight_id
  `;
  return rows.map(
    (r) =>
      `${String(r.id).slice(-2)} ${String(r.c)} ${String(r.insight_type)}/${String(r.severity)}/${String(r.status)} ${String(r.s)}|${String(r.t)} "${String(r.title)}" ${Number(r.bl)}`,
  );
}

function direct(projection: ProjectionIdentity, event: OrderedStreamEvent): Promise<unknown> {
  return db.sql.begin((tx) => createAnalyticsInsightProjector(projection).applyEvent(tx, event));
}

const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

describe("analytics insight projector", () => {
  it("writes the insight, mapping every field of the closed state (createdAt to the microsecond, null keys, the display text at its bounds)", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, insight(userId, hex(0xa1), "2026-09-07T08:30:00.000001Z"))));
    await direct(
      projection,
      streamEvent(
        userId,
        envelopeFor(
          userId,
          2,
          insight(userId, hex(0xa2), "2026-09-07T09:00:00Z", {
            type: "devir_tikanmasi",
            severity: "kritik",
            status: "arsiv",
            title: "\u{1F4DA}".repeat(200),
            body: "\u{1F4DA}".repeat(2000),
            subjectId: null,
            topicId: "",
          }),
        ),
      ),
    );
    expect(await state(projection, userId)).toEqual([
      `a2 2026-09-07T09:00:00.000000 devir_tikanmasi/kritik/arsiv NULL| "${"\u{1F4DA}".repeat(200)}" 2000`,
      'a1 2026-09-07T08:30:00.000001 zayif_konu/uyari/aktif matematik|mat-sayilar "Sayılar zayıf" 34',
    ]);
  });

  it("a later event for the same insight REPLACES it (a status change — read, resolved, archived — keeps one row)", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const id = hex(0xb1);
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, insight(userId, id, "2026-09-07T08:30:00Z"))));
    await direct(projection, streamEvent(userId, envelopeFor(userId, 2, insight(userId, id, "2026-09-07T08:30:00Z", { status: "okundu" }))));
    await direct(projection, streamEvent(userId, envelopeFor(userId, 3, insight(userId, id, "2026-09-07T08:30:00Z", { status: "cozuldu", severity: "bilgi", title: "Çözüldü", body: "b", topicId: null }))));
    expect(await state(projection, userId)).toEqual(['b1 2026-09-07T08:30:00.000000 zayif_konu/bilgi/cozuldu matematik|NULL "Çözüldü" 1']);
  });

  it("other insights, versions and learners are untouched", async () => {
    const v1 = uniqueProjection(1);
    const v2 = { ...v1, version: 2 };
    const userId = randomUUID();
    const other = randomUUID();
    await direct(v1, streamEvent(userId, envelopeFor(userId, 1, insight(userId, hex(0xc1), "2026-09-07T08:30:00Z"))));
    await direct(v2, streamEvent(userId, envelopeFor(userId, 1, insight(userId, hex(0xc1), "2026-09-07T08:30:00Z", { status: "okundu" }))));
    await direct(v1, streamEvent(other, envelopeFor(other, 1, insight(other, hex(0xc1), "2026-09-07T08:30:00Z", { status: "arsiv" }))));
    expect(await state(v1, userId)).toEqual(['c1 2026-09-07T08:30:00.000000 zayif_konu/uyari/aktif matematik|mat-sayilar "Sayılar zayıf" 34']);
    expect(await state(v2, userId)).toEqual(['c1 2026-09-07T08:30:00.000000 zayif_konu/uyari/okundu matematik|mat-sayilar "Sayılar zayıf" 34']);
    expect(await state(v1, other)).toEqual(['c1 2026-09-07T08:30:00.000000 zayif_konu/uyari/arsiv matematik|mat-sayilar "Sayılar zayıf" 34']);
  });

  it("rejects invalid envelopes, mismatches and unstorable values as poison, writing nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const good = envelopeFor(userId, 1, insight(userId, hex(0xd1), "2026-09-07T08:30:00Z"));
    const payload = good.payload as InsightLiveState;
    const cases: Array<[string, OrderedStreamEvent, string]> = [
      ["not an envelope", streamEvent(userId, good, { envelope: { synthetic: true } }), "INSIGHT_INVALID_ENVELOPE"],
      ["wrong type", streamEvent(userId, { ...good, type: "review.item.changed" }), "INSIGHT_INVALID_ENVELOPE"],
      ["wrong aggregate type", streamEvent(userId, { ...good, aggregateType: "learner_review_items" }), "INSIGHT_INVALID_ENVELOPE"],
      ["undeclared field (closed object)", streamEvent(userId, { ...good, payload: { ...payload, ruleKey: "r1" } }), "INSIGHT_INVALID_ENVELOPE"],
      ["a tombstone carrying a live field", streamEvent(userId, { ...good, payload: { userId, insightId: hex(0xd1), deleted: true, status: "arsiv" } }), "INSIGHT_INVALID_ENVELOPE"],
      ["a live state with deleted: true", streamEvent(userId, { ...good, payload: { ...payload, deleted: true } }), "INSIGHT_INVALID_ENVELOPE"],
      ["a tombstone of another learner", streamEvent(userId, { ...good, payload: { userId: randomUUID(), insightId: hex(0xd1), deleted: true } }), "INSIGHT_EVENT_MISMATCH"],
      ["unknown type", streamEvent(userId, { ...good, payload: { ...payload, type: "baska" } }), "INSIGHT_INVALID_ENVELOPE"],
      ["unknown severity", streamEvent(userId, { ...good, payload: { ...payload, severity: "orta" } }), "INSIGHT_INVALID_ENVELOPE"],
      ["unknown status", streamEvent(userId, { ...good, payload: { ...payload, status: "silindi" } }), "INSIGHT_INVALID_ENVELOPE"],
      ["empty title", streamEvent(userId, { ...good, payload: { ...payload, title: "" } }), "INSIGHT_INVALID_ENVELOPE"],
      ["body over 2000", streamEvent(userId, { ...good, payload: { ...payload, body: "b".repeat(2001) } }), "INSIGHT_INVALID_ENVELOPE"],
      ["key over 128", streamEvent(userId, { ...good, payload: { ...payload, topicId: "t".repeat(129) } }), "INSIGHT_INVALID_ENVELOPE"],
      ["createdAt with an offset", streamEvent(userId, { ...good, payload: { ...payload, createdAt: "2026-09-07T08:30:00+03:00" } }), "INSIGHT_INVALID_ENVELOPE"],
      ["other owner", streamEvent(userId, good, { userId: randomUUID() }), "INSIGHT_EVENT_MISMATCH"],
      ["null owner", streamEvent(userId, good, { userId: null }), "INSIGHT_EVENT_MISMATCH"],
      ["sequence differs", streamEvent(userId, good, { sequence: 2 }), "INSIGHT_EVENT_MISMATCH"],
      ["different event id", streamEvent(userId, good, { eventId: randomUUID() }), "INSIGHT_EVENT_MISMATCH"],
      ["aggregateId mismatch", streamEvent(userId, { ...good, aggregateId: randomUUID() }), "INSIGHT_EVENT_MISMATCH"],
      ["payload userId mismatch", streamEvent(userId, { ...good, payload: { ...payload, userId: randomUUID() } }), "INSIGHT_EVENT_MISMATCH"],
      ["year 0000 createdAt", streamEvent(userId, { ...good, payload: { ...payload, createdAt: "0000-02-29T00:00:00Z" } }), "INSIGHT_UNSTORABLE_VALUE"],
      ["NUL in the title", streamEvent(userId, { ...good, payload: { ...payload, title: "a\u0000" } }), "INSIGHT_UNSTORABLE_VALUE"],
      ["NUL in the body", streamEvent(userId, { ...good, payload: { ...payload, body: "\u0000" } }), "INSIGHT_UNSTORABLE_VALUE"],
      ["NUL in a key", streamEvent(userId, { ...good, payload: { ...payload, subjectId: "\u0000" } }), "INSIGHT_UNSTORABLE_VALUE"],
    ];
    for (const [label, event, code] of cases) {
      const err = await direct(projection, event).then(() => null, (e: unknown) => e);
      expect(err, label).toBeInstanceOf(PoisonEventError);
      expect((err as PoisonEventError).code, label).toBe(code);
    }
    expect(await state(projection, userId)).toEqual([]);
  });

  it("§6 — a TOMBSTONE deletes exactly that insight's row (other insights, versions and learners untouched); on an absent row it is a no-op; a later live state re-creates it", async () => {
    const v1 = uniqueProjection(1);
    const v2 = { ...v1, version: 2 };
    const userId = randomUUID();
    const other = randomUUID();
    const [gone, kept] = [hex(0x1d1), hex(0x1d2)];
    const tomb = (u: string, insightId: string) => ({ userId: u, insightId, deleted: true });
    await direct(v1, streamEvent(userId, envelopeFor(userId, 1, insight(userId, gone, "2026-09-07T08:30:00Z"))));
    await direct(v1, streamEvent(userId, envelopeFor(userId, 2, insight(userId, kept, "2026-09-06T08:30:00Z", { status: "okundu" }))));
    await direct(v2, streamEvent(userId, envelopeFor(userId, 1, insight(userId, gone, "2026-09-07T08:30:00Z"))));
    await direct(v1, streamEvent(other, envelopeFor(other, 1, insight(other, gone, "2026-09-07T08:30:00Z"))));

    // the tombstone id in upper case still matches the stored lower-case row
    await direct(v1, streamEvent(userId, envelopeFor(userId, 3, tomb(userId, gone.toUpperCase()))));
    expect(await state(v1, userId)).toEqual(['d2 2026-09-06T08:30:00.000000 zayif_konu/uyari/okundu matematik|mat-sayilar "Sayılar zayıf" 34']);
    expect(await state(v2, userId)).toHaveLength(1);
    expect(await state(v1, other)).toHaveLength(1);

    // a repeated tombstone (a later sequence) for a row that is already gone changes nothing and is not poison
    await direct(v1, streamEvent(userId, envelopeFor(userId, 4, tomb(userId, gone))));
    expect(await state(v1, userId)).toHaveLength(1);

    await direct(v1, streamEvent(userId, envelopeFor(userId, 5, insight(userId, gone, "2026-09-07T08:30:00Z", { title: "Geri geldi" }))));
    expect((await state(v1, userId))[0]).toBe('d1 2026-09-07T08:30:00.000000 zayif_konu/uyari/aktif matematik|mat-sayilar "Geri geldi" 34');
  });

  it("matches ids case-insensitively and stores them canonical lower-case", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const insightId = "00000000-0000-4000-8000-0000000000EA";
    const eventId = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId.toUpperCase(), 1, insight(userId.toUpperCase(), insightId, "2026-09-07T08:30:00Z"), eventId.toUpperCase()), { eventId }));
    await direct(projection, streamEvent(userId, envelopeFor(userId, 2, insight(userId, insightId.toLowerCase(), "2026-09-07T08:30:00Z", { status: "okundu" }))));
    const rows = await db.sql`SELECT insight_id::text AS id, status FROM learner_home_insights WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid`;
    expect(rows.map((r) => `${String(r.id)} ${String(r.status)}`)).toEqual(["00000000-0000-4000-8000-0000000000ea okundu"]);
  });

  it("through the engine: SNAPSHOT_REQUIRED buffers while WARMING, quarantines a poison insight, and a rollback persists nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const buffered = await applyOrderedEvent(db.sql, {
      projection,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      projector: createAnalyticsInsightProjector(projection),
      retry: { maxAttempts: 1 },
      event: streamEvent(userId, envelopeFor(userId, 1, insight(userId, hex(0xe1), "2026-09-07T08:30:00Z"))),
    });
    expect(buffered).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await state(projection, userId)).toEqual([]);

    const live = uniqueProjection();
    const bad = envelopeFor(userId, 1, insight(userId, hex(0xe2), "0000-01-01T00:00:00Z"));
    const quarantined = await applyOrderedEvent(db.sql, { projection: live, bootstrapMode: "FROM_ZERO", projector: createAnalyticsInsightProjector(live), retry: { maxAttempts: 1 }, event: streamEvent(userId, bad) });
    expect(quarantined).toMatchObject({ outcome: "QUARANTINED", errorCode: "INSIGHT_UNSTORABLE_VALUE" });

    const err = await db.sql
      .begin(async (tx) => {
        await createAnalyticsInsightProjector(projection).applyEvent(tx, streamEvent(userId, envelopeFor(userId, 1, insight(userId, hex(0xe3), "2026-09-07T08:30:00Z"))));
        throw new Error("boom after the effect");
      })
      .then(() => null, (e: unknown) => e);
    expect((err as Error).message).toBe("boom after the effect");
    expect(await state(projection, userId)).toEqual([]);
  });
});

describe("insight snapshot attach (replace at watermark)", () => {
  const base = (projection: ProjectionIdentity, userId: string, watermark: number, insights: InsightLiveState[]) => ({
    projection,
    sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME,
    userId,
    bootstrapMode: "SNAPSHOT_REQUIRED" as const,
    watermark,
    insights,
    retry: { maxAttempts: 1 },
  });

  it("replaces the learner's whole insight state at W and drains the buffered tail above W; events <= W become duplicates", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const [i1, i2, i3, stale] = [hex(0xf1), hex(0xf2), hex(0xf3), hex(0xf9)];
    const projector = createAnalyticsInsightProjector(projection);
    const apply = (sequence: number, payload: InsightLiveState) =>
      applyOrderedEvent(db.sql, { projection, bootstrapMode: "SNAPSHOT_REQUIRED", projector, retry: { maxAttempts: 1 }, event: streamEvent(userId, envelopeFor(userId, sequence, payload)) });
    await db.sql.begin((tx) => projector.applyEvent(tx, streamEvent(userId, envelopeFor(userId, 1, insight(userId, stale, "2026-01-01T00:00:00Z")))));
    expect(await apply(2, insight(userId, i1, "2026-09-07T08:00:00Z", { status: "arsiv" }))).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await apply(4, insight(userId, i3, "2026-09-09T08:00:00Z"))).toMatchObject({ outcome: "BUFFERED_WARMING" });
    expect(await apply(5, insight(userId, i2, "2026-09-08T08:00:00Z", { status: "okundu" }))).toMatchObject({ outcome: "BUFFERED_WARMING" });

    const outcome = await attachAnalyticsInsightSnapshot(
      db.sql,
      base(projection, userId, 3, [insight(userId, i2, "2026-09-08T08:00:00Z"), insight(userId, i1, "2026-09-07T08:00:00Z", { status: "cozuldu" })]),
    );
    expect(outcome).toMatchObject({ outcome: "ATTACHED", watermark: 3, appliedThrough: 5, drained: 2, streamState: "LIVE" });
    expect(await state(projection, userId)).toEqual([
      'f3 2026-09-09T08:00:00.000000 zayif_konu/uyari/aktif matematik|mat-sayilar "Sayılar zayıf" 34',
      'f2 2026-09-08T08:00:00.000000 zayif_konu/uyari/okundu matematik|mat-sayilar "Sayılar zayıf" 34',
      'f1 2026-09-07T08:00:00.000000 zayif_konu/uyari/cozuldu matematik|mat-sayilar "Sayılar zayıf" 34',
    ]);
    expect(await apply(3, insight(userId, i1, "2026-09-07T08:00:00Z"))).toMatchObject({ outcome: "DUPLICATE" });
  });

  it("an empty snapshot is a valid baseline (no insights): it clears the learner's rows and goes LIVE", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await direct(projection, streamEvent(userId, envelopeFor(userId, 1, insight(userId, hex(0x101), "2026-09-07T08:30:00Z"))));
    expect(await attachAnalyticsInsightSnapshot(db.sql, base(projection, userId, 0, []))).toMatchObject({ outcome: "ATTACHED", streamState: "LIVE" });
    expect(await state(projection, userId)).toEqual([]);
  });

  it("refuses an invalid snapshot before any write: foreign learner, invalid insight, duplicate insight, unstorable value, non-UUID learner", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const id = hex(0x111);
    const bad: Array<[string, InsightLiveState[]]> = [
      ["foreign learner", [insight(randomUUID(), id, "2026-09-07T08:30:00Z")]],
      ["invalid insight", [{ ...insight(userId, id, "2026-09-07T08:30:00Z"), title: "" }]],
      ["undeclared field", [{ ...insight(userId, id, "2026-09-07T08:30:00Z"), dedupeKey: "k" } as unknown as InsightLiveState]],
      ["a tombstone (a snapshot holds live insights only)", [{ userId, insightId: id, deleted: true } as unknown as InsightLiveState]],
      ["duplicate insight", [insight(userId, id, "2026-09-07T08:30:00Z"), insight(userId, id.toUpperCase(), "2026-09-06T08:30:00Z")]],
      ["unstorable createdAt", [insight(userId, id, "0000-01-01T00:00:00Z")]],
      ["unstorable text", [insight(userId, id, "2026-09-07T08:30:00Z", { body: "\u0000" })]],
    ];
    for (const [label, insights] of bad) {
      await expect(attachAnalyticsInsightSnapshot(db.sql, base(projection, userId, 1, insights)), label).rejects.toBeInstanceOf(InvalidProjectionInputError);
    }
    await expect(attachAnalyticsInsightSnapshot(db.sql, base(projection, "nope", 1, []))).rejects.toBeInstanceOf(InvalidProjectionInputError);
    const cp = await db.sql`SELECT count(*)::int AS n FROM projection_checkpoints WHERE projection_name = ${projection.name}`;
    expect(Number(cp[0].n)).toBe(0);
  });

  it("is all-or-nothing: a failure just before COMMIT leaves neither rows nor a checkpoint", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const err = await attachAnalyticsInsightSnapshot(db.sql, {
      ...base(projection, userId, 2, [insight(userId, hex(0x121), "2026-09-07T08:30:00Z")]),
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

  it("a purged (fenced) learner: the purge removes the insight rows (display text included), and a later attach is FENCED and writes nothing", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    await attachAnalyticsInsightSnapshot(db.sql, base(projection, userId, 1, [insight(userId, hex(0x131), "2026-09-07T08:30:00Z")]));
    expect(await state(projection, userId)).toHaveLength(1);
    await fenceAndPurgeUser(db.sql, userId);
    expect(await state(projection, userId)).toEqual([]);
    expect(await attachAnalyticsInsightSnapshot(db.sql, base(projection, userId, 2, [insight(userId, hex(0x131), "2026-09-07T08:30:00Z")]))).toEqual({ outcome: "FENCED" });
    expect(await state(projection, userId)).toEqual([]);
  });
});
