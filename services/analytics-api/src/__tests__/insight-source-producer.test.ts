/**
 * @fileoverview W4-N — the Analytics PRODUCER of `insight.changed` v1 (docs/architecture/W4N_REMAINING_TILE_SOURCES.md
 * §2). Mirrors the Exams W4-M producer test.
 *
 * Proves, against the real PostgreSQL repository (embedded PGlite under `npm test`, a live PostgreSQL when
 * `TEST_ANALYTICS_DATABASE_URL` is set), that EVERY insight write path (reconcileInsights, markInsightRead,
 * archiveInsight, importBackup, and the repository's createInsight / upsertInsight / batchUpsertInsights /
 * resolveInsights) emits — in its OWN transaction — exactly one strictly valid event per insight whose state actually
 * changed (gapless learner stream sequence, payload = the insight's complete state after the write, or a TOMBSTONE for
 * exactly every row a restore removed — W4-N §6), emits NOTHING when nothing changed, rolls the event, the sequence and
 * the write back together (commit-time failure), refuses a restore that would take over another learner's insight
 * (409 INSIGHT_OWNERSHIP_CONFLICT), and that legacy rows the contract cannot carry degrade on the wire instead of
 * blocking a write (the owner rows stay untouched).
 * Synthetic learners only.
 *
 * The expected insight states are NEVER built with the production row → state mapper (`events/insight-state.ts`): they
 * come from explicitly written fixture objects, or from this file's OWN raw-SQL read of the `insights` table with a
 * hand-written column → field mapping and its own timestamp formatting, so a wrong mapping in the producer fails here.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  INSIGHT_CHANGED_AGGREGATE_TYPE,
  INSIGHT_CHANGED_EVENT_TYPE,
  INSIGHT_CHANGED_PRODUCER,
  validateInsightChangedEvent,
  type CreateInsightInput,
  type InsightChangedEvent,
  type InsightDto,
  type InsightLiveState,
  type InsightSeverity,
  type InsightState,
  type InsightStatus,
  type InsightType,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createTestAnalyticsDatabase, type TestAnalyticsPostgresInstance } from "./test-pg-helper.js";
import { PostgresInsightsRepository } from "../adapters/postgres-insights-repository.js";
import { InMemoryInsightsRepository } from "../adapters/in-memory-insights-repository.js";
import { INSIGHT_OWNERSHIP_CONFLICT_CODE } from "../domain/insight-import.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../app.js";
import { runAnalyticsMigrations } from "../db/migrate.js";
import { readInsightStreamSequence } from "../events/insight-stream.js";

let db: TestAnalyticsPostgresInstance;
let repo: PostgresInsightsRepository;

beforeAll(async () => {
  db = await createTestAnalyticsDatabase();
  repo = new PostgresInsightsRepository(db.sql);
});

afterAll(async () => {
  await db?.close();
});

// The wire placeholders, written here by hand (not imported from the producer).
const UNTITLED = "(başlıksız içgörü)";
const NO_BODY = "(açıklama yok)";

/** The live payload of an event (fails the test on a tombstone) — narrows the `insight.changed` union for field access. */
function livePayload(e: { payload: InsightState }): InsightLiveState {
  if (e.payload.deleted) throw new Error(`expected a live insight state, got a tombstone for ${e.payload.insightId}`);
  return e.payload;
}

function parseEnvelope<T>(raw: unknown): T {
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
}

/** Every outbox event of the learner, in stream order (the redundant source columns agree with the envelope). */
async function eventsOf(userId: string): Promise<InsightChangedEvent[]> {
  const rows = await db.sql<
    { envelope: unknown; event_type: string; aggregate_type: string; aggregate_id: string; contract_version: string }[]
  >`
    SELECT envelope, event_type, aggregate_type, aggregate_id, contract_version
    FROM domain_outbox WHERE aggregate_id = ${userId}
  `;
  const events = rows.map((r) => {
    const env = parseEnvelope<InsightChangedEvent>(r.envelope);
    expect(r.event_type).toBe(env.type);
    expect(r.aggregate_type).toBe(env.aggregateType);
    expect(r.aggregate_id).toBe(env.aggregateId);
    expect(r.contract_version).toBe(env.version);
    return env;
  });
  return events.sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

/** Assert the learner's WHOLE stream is gapless 1..N, strictly valid, keyed by the learner; the stream row equals N. */
async function expectGaplessStream(userId: string): Promise<InsightChangedEvent[]> {
  const events = await eventsOf(userId);
  events.forEach((e, i) => {
    expect(validateInsightChangedEvent(e), `event #${i + 1} strictly valid`).toBe(true);
    expect(e.aggregateVersion).toBe(i + 1);
    expect(e.type).toBe(INSIGHT_CHANGED_EVENT_TYPE);
    expect(e.version).toBe("1.0.0");
    expect(e.producer).toBe(INSIGHT_CHANGED_PRODUCER);
    expect(e.aggregateType).toBe(INSIGHT_CHANGED_AGGREGATE_TYPE);
    expect(e.aggregateId).toBe(userId);
    expect(e.payload.userId).toBe(userId);
  });
  expect(await readInsightStreamSequence(db.sql, userId)).toBe(events.length);
  return events;
}

/** The events a write emitted: everything after the stream position captured before it. */
async function emittedBy(userId: string, write: () => Promise<unknown>): Promise<InsightChangedEvent[]> {
  const before = await readInsightStreamSequence(db.sql, userId);
  await write();
  const all = await expectGaplessStream(userId);
  return all.filter((e) => e.aggregateVersion > before);
}

async function streamRow(userId: string): Promise<number> {
  const rows = await db.sql<{ last_sequence: unknown }[]>`SELECT last_sequence FROM insight_stream WHERE user_id = ${userId}::uuid`;
  return rows.length === 0 ? 0 : Number(rows[0].last_sequence);
}

async function outboxCount(userId: string): Promise<number> {
  const [row] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox WHERE aggregate_id = ${userId}`;
  return Number(row.n);
}

interface RawInsightRow {
  id: string;
  user_id: string;
  type: string;
  severity: string;
  status: string;
  title: string;
  body: string;
  subject_id: string | null;
  topic_id: string | null;
  us: string;
}

/**
 * The insight's complete wire state as the database holds it NOW — an INDEPENDENT oracle: this file's own `SELECT` of
 * the raw columns, a hand-written column → field mapping, `createdAt` formatted from the epoch microseconds (an
 * integer) with JavaScript's own UTC formatting (not `to_char`), and code-point truncation written here.
 */
async function sourceInsightState(insightId: string): Promise<InsightLiveState> {
  const rows = await db.sql<RawInsightRow[]>`
    SELECT id::text AS id, user_id::text AS user_id, type, severity, status, title, body, subject_id, topic_id,
           (extract(epoch FROM created_at) * 1000000)::bigint::text AS us
    FROM insights WHERE id = ${insightId}::uuid
  `;
  expect(rows, `insight ${insightId}`).toHaveLength(1);
  const r = rows[0];
  const us = BigInt(r.us);
  const million = BigInt(1000000);
  const ms = Number(us / BigInt(1000));
  const micro = Number(((us % million) + million) % million);
  const cut = (s: string, n: number, empty: string) => (s === "" ? empty : [...s].slice(0, n).join(""));
  const key = (k: string | null) => (k === null || [...k].length > 128 ? null : k);
  return {
    userId: r.user_id,
    insightId: r.id,
    deleted: false,
    type: r.type as InsightType,
    severity: r.severity as InsightSeverity,
    status: r.status as InsightStatus,
    title: cut(r.title, 200, UNTITLED),
    body: cut(r.body, 2000, NO_BODY),
    subjectId: key(r.subject_id),
    topicId: key(r.topic_id),
    createdAt: `${new Date(ms).toISOString().slice(0, 19)}.${String(micro).padStart(6, "0")}Z`,
  };
}

/** Replay the learner's WHOLE stream (last event per insight) and compare it with the snapshot at the same watermark. */
async function expectSnapshotEqualsReplay(userId: string): Promise<void> {
  const events = await expectGaplessStream(userId);
  const replayed = new Map<string, InsightState>();
  for (const e of events) {
    // a tombstone removes the insight from the replayed state (the snapshot carries live insights only)
    if (e.payload.deleted) replayed.delete(e.payload.insightId);
    else replayed.set(e.payload.insightId, e.payload);
  }
  const snapshot = await repo.getInsightSnapshot({ userId, limit: 100 });
  expect(snapshot.streamSequence).toBe(events.length);
  expect(snapshot.nextCursor).toBeNull();
  const byId = (a: { insightId: string }, b: { insightId: string }) => (a.insightId < b.insightId ? -1 : a.insightId > b.insightId ? 1 : 0);
  expect([...snapshot.insights].sort(byId)).toEqual([...replayed.values()].sort(byId));
}

function signal(key: string, overrides: Partial<CreateInsightInput> = {}): CreateInsightInput {
  return {
    type: "zayif_konu",
    severity: "uyari",
    title: `Zayıf konu: ${key}`,
    body: `${key} konusunda son denemelerde düşüş var.`,
    subjectId: "matematik",
    topicId: key,
    ruleKey: "R1",
    dedupeKey: `R1:${key}`,
    ...overrides,
  };
}

/** A backup DTO (the import body shape), written by hand. */
function dto(userId: string, overrides: Partial<InsightDto> = {}): InsightDto {
  return {
    id: randomUUID(),
    userId,
    type: "tekrar_birikimi",
    severity: "bilgi",
    title: "Tekrar birikiyor",
    body: "Bekleyen tekrar sayısı arttı.",
    subjectId: null,
    topicId: null,
    status: "aktif",
    ruleKey: "R4",
    dedupeKey: `R4:${randomUUID()}`,
    createdAt: "2026-05-01T08:00:00.000Z",
    updatedAt: "2026-05-01T08:00:00.000Z",
    ...overrides,
  };
}

describe("W4-N producer — schema", () => {
  it("the Analytics DB holds exactly its insights table plus the delivery-only outbox and the learner stream", async () => {
    const tables = await db.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    expect(tables.map((t) => t.table_name).sort()).toEqual(["domain_outbox", "insight_stream", "insights"]);
  });

  it("the outbox envelope bound is the shared 262 144 bytes", async () => {
    const [row] = await db.sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'chk_domain_outbox_envelope_size'
    `;
    expect(row.def).toContain("262144");
  });

  it("the migration is idempotent and converges an outbox created under another bound to the shared one", async () => {
    const userId = randomUUID();
    await repo.createInsight(userId, signal("idempotent"));
    const before = await eventsOf(userId);
    await db.sql.unsafe(`
      ALTER TABLE domain_outbox
        DROP CONSTRAINT chk_domain_outbox_envelope_size,
        ADD CONSTRAINT chk_domain_outbox_envelope_size CHECK (pg_column_size(envelope) <= 8192)
    `);
    await runAnalyticsMigrations(db.sql);
    expect(await eventsOf(userId)).toEqual(before);
    expect(await readInsightStreamSequence(db.sql, userId)).toBe(1);
    const [row] = await db.sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'chk_domain_outbox_envelope_size'
    `;
    expect(row.def).toContain("262144");
    await expect(db.sql`INSERT INTO insight_stream (user_id, last_sequence) VALUES (${randomUUID()}::uuid, -1)`).rejects.toThrow();
  });
});

describe("W4-N producer — createInsight", () => {
  it("emits ONE live event carrying exactly the contract fields (hand-written expectation; no rule / dedupe key, no updatedAt)", async () => {
    const userId = randomUUID();
    const id = randomUUID();
    const events = await emittedBy(userId, () =>
      repo.createInsight(userId, {
        id,
        type: "dusus_trendi",
        severity: "kritik",
        title: "Matematik netleri düşüyor",
        body: "Son üç denemede matematik neti 4 puan geriledi.",
        subjectId: "matematik",
        topicId: null,
        status: "aktif",
        ruleKey: "R2",
        dedupeKey: "R2:matematik",
        createdAt: "2026-06-01T09:30:00.250Z",
      }),
    );
    expect(events).toHaveLength(1);
    expect(events[0].payload).toEqual({
      userId,
      insightId: id,
      deleted: false,
      type: "dusus_trendi",
      severity: "kritik",
      status: "aktif",
      title: "Matematik netleri düşüyor",
      body: "Son üç denemede matematik neti 4 puan geriledi.",
      subjectId: "matematik",
      topicId: null,
      createdAt: "2026-06-01T09:30:00.250000Z",
    });
    expect(Object.keys(events[0].payload).sort()).toEqual(
      ["body", "createdAt", "deleted", "insightId", "severity", "status", "subjectId", "title", "topicId", "type", "userId"],
    );
  });

  it("createdAt keeps the stored microseconds and the UTC 'Z' form", async () => {
    const userId = randomUUID();
    const { id } = await repo.createInsight(userId, signal("micro"));
    await db.sql`UPDATE insights SET created_at = '2026-01-02 03:04:05.123456+03' WHERE id = ${id}::uuid`;
    const [event] = await emittedBy(userId, () => repo.markInsightRead(userId, id));
    expect(livePayload(event).createdAt).toBe("2026-01-02T00:04:05.123456Z");
    expect(event.payload).toEqual(await sourceInsightState(id));
  });
});

describe("W4-N producer — reconcileInsights (emit only for rows whose state actually changed)", () => {
  it("first run: one live event per inserted signal, in createdAt then insightId order", async () => {
    const userId = randomUUID();
    const events = await emittedBy(userId, async () => {
      expect(
        await repo.reconcileInsights(userId, { signals: [signal("a"), signal("b"), signal("c")], evaluatedTopicIds: ["a", "b", "c"] }),
      ).toEqual({ created: 3, resolved: 0 });
    });
    expect(events).toHaveLength(3);
    const ids = (await repo.listInsights(userId)).map((i) => i.id);
    expect(events.map((e) => e.payload.insightId).sort()).toEqual([...ids].sort());
    for (const e of events) expect(e.payload).toEqual(await sourceInsightState(e.payload.insightId));
    const order = events.map((e) => [livePayload(e).createdAt, e.payload.insightId].join("|"));
    expect(order).toEqual([...order].sort());
  });

  it("a re-run that re-derives identical signals changes nothing and emits nothing (no sequence consumed)", async () => {
    const userId = randomUUID();
    const input = { signals: [signal("a"), signal("b")], evaluatedTopicIds: ["a", "b"] };
    await repo.reconcileInsights(userId, input);
    const w = await streamRow(userId);
    const events = await emittedBy(userId, async () => {
      expect(await repo.reconcileInsights(userId, input)).toEqual({ created: 0, resolved: 0 });
    });
    expect(events).toEqual([]);
    expect(await streamRow(userId)).toBe(w);
  });

  it("a dropped signal is resolved: exactly ONE event (status cozuldu); the kept and re-derived ones emit nothing", async () => {
    const userId = randomUUID();
    await repo.reconcileInsights(userId, { signals: [signal("a"), signal("b"), signal("c")], evaluatedTopicIds: ["a", "b", "c"] });
    const c = (await repo.listInsights(userId)).find((i) => i.dedupeKey === "R1:c")!;
    const before = await sourceInsightState(c.id);
    const events = await emittedBy(userId, async () => {
      expect(await repo.reconcileInsights(userId, { signals: [signal("a"), signal("b")], evaluatedTopicIds: ["a", "b", "c"] })).toEqual({
        created: 0,
        resolved: 1,
      });
    });
    expect(events.map((e) => e.payload)).toEqual([{ ...before, status: "cozuldu" }]);
  });

  it("the R9 exception (an R1 insight for a topic not re-evaluated) and a signal whose insight was already read emit nothing", async () => {
    const userId = randomUUID();
    await repo.reconcileInsights(userId, { signals: [signal("a"), signal("b")], evaluatedTopicIds: ["a", "b"] });
    const b = (await repo.listInsights(userId)).find((i) => i.dedupeKey === "R1:b")!;
    await repo.markInsightRead(userId, b.id);
    const events = await emittedBy(userId, async () => {
      // "a" is not triggered but also not evaluated (R9: left alone); "b" is triggered again but already `okundu`
      expect(await repo.reconcileInsights(userId, { signals: [signal("b")], evaluatedTopicIds: ["b"] })).toEqual({
        created: 0,
        resolved: 0,
      });
    });
    expect(events).toEqual([]);
  });

  it("mixed: resolves and inserts in one transaction, one event per changed insight", async () => {
    const userId = randomUUID();
    await repo.reconcileInsights(userId, { signals: [signal("a"), signal("b")], evaluatedTopicIds: ["a", "b"] });
    const events = await emittedBy(userId, async () => {
      expect(
        await repo.reconcileInsights(userId, {
          signals: [signal("b"), signal("trend", { type: "dusus_trendi", ruleKey: "R2", dedupeKey: "R2:matematik", topicId: null })],
          evaluatedTopicIds: ["a", "b"],
        }),
      ).toEqual({ created: 1, resolved: 1 });
    });
    expect(events).toHaveLength(2);
    expect(events.map((e) => livePayload(e).status).sort()).toEqual(["aktif", "cozuldu"]);
    for (const e of events) expect(e.payload).toEqual(await sourceInsightState(e.payload.insightId));
    await expectSnapshotEqualsReplay(userId);
  });
});

describe("W4-N producer — markInsightRead / archiveInsight / resolveInsights", () => {
  it("mark-read emits the insight with status okundu; a second mark-read, an unknown insight or another learner's emits nothing", async () => {
    const userId = randomUUID();
    const other = randomUUID();
    const { id } = await repo.createInsight(userId, signal("read"));
    const { id: foreign } = await repo.createInsight(other, signal("foreign"));
    const before = await sourceInsightState(id);
    const [event, ...rest] = await emittedBy(userId, async () => expect(await repo.markInsightRead(userId, id)).toBe(true));
    expect(rest).toEqual([]);
    expect(event.payload).toEqual({ ...before, status: "okundu" });

    expect(await emittedBy(userId, async () => expect(await repo.markInsightRead(userId, id)).toBe(true))).toEqual([]);
    expect(await emittedBy(userId, async () => expect(await repo.markInsightRead(userId, randomUUID())).toBe(false))).toEqual([]);
    expect(await emittedBy(userId, async () => expect(await repo.markInsightRead(userId, foreign)).toBe(false))).toEqual([]);
    expect(await streamRow(other)).toBe(1);
  });

  it("archive emits the insight with status arsiv; archiving it again emits nothing", async () => {
    const userId = randomUUID();
    const { id } = await repo.createInsight(userId, signal("archive"));
    const before = await sourceInsightState(id);
    const events = await emittedBy(userId, async () => expect(await repo.archiveInsight(userId, id)).toBe(true));
    expect(events.map((e) => e.payload)).toEqual([{ ...before, status: "arsiv" }]);
    expect(await emittedBy(userId, () => repo.archiveInsight(userId, id))).toEqual([]);
  });

  it("resolveInsights emits only for insights it really changed", async () => {
    const userId = randomUUID();
    const { id: a } = await repo.createInsight(userId, signal("ra"));
    const { id: b } = await repo.createInsight(userId, signal("rb", { status: "cozuldu" }));
    const events = await emittedBy(userId, async () => expect(await repo.resolveInsights(userId, [a, b, randomUUID()])).toBe(2));
    expect(events.map((e) => [e.payload.insightId, livePayload(e).status])).toEqual([[a, "cozuldu"]]);
  });
});

describe("W4-N producer — upsertInsight / batchUpsertInsights", () => {
  it("upsert: a new insight emits; the same content again emits nothing; changed content emits its new state", async () => {
    const userId = randomUUID();
    const first = await emittedBy(userId, () => repo.upsertInsight(userId, signal("u")));
    expect(first).toHaveLength(1);
    expect(await emittedBy(userId, () => repo.upsertInsight(userId, signal("u")))).toEqual([]);
    const changed = await emittedBy(userId, () => repo.upsertInsight(userId, signal("u", { title: "Yeni başlık", severity: "kritik" })));
    expect(changed).toHaveLength(1);
    expect(changed[0].payload).toMatchObject({ insightId: first[0].payload.insightId, title: "Yeni başlık", severity: "kritik" });
    expect(changed[0].payload).toEqual(await sourceInsightState(first[0].payload.insightId));
  });

  it("batch: one event per insight actually inserted; an existing dedupe key emits nothing", async () => {
    const userId = randomUUID();
    await repo.createInsight(userId, signal("existing"));
    const events = await emittedBy(userId, async () =>
      expect(await repo.batchUpsertInsights(userId, [signal("existing"), signal("n1"), signal("n2")])).toEqual({ created: 2, skipped: 1 }),
    );
    expect(events.map((e) => livePayload(e).topicId).sort()).toEqual(["n1", "n2"]);
  });
});

describe("W4-N producer — importBackup", () => {
  it("one event per insight whose state the restore changed; an insight written back unchanged emits nothing", async () => {
    const userId = randomUUID();
    const { id: same } = await repo.createInsight(userId, signal("same", { createdAt: "2026-04-01T00:00:00.000Z" }));
    const { id: changed } = await repo.createInsight(userId, signal("changed", { createdAt: "2026-04-02T00:00:00.000Z" }));
    const backup = (await repo.exportBackup(userId)).insights;
    const fresh = dto(userId, { createdAt: "2026-04-03T00:00:00.000Z" });
    const events = await emittedBy(userId, async () => {
      const res = await repo.importBackup(userId, {
        insights: [...backup.map((i) => (i.id === changed ? { ...i, status: "okundu" as const } : i)), fresh],
      });
      expect(res).toEqual({ success: true, counts: { insights: 3 } });
    });
    expect(events.map((e) => e.payload.insightId)).toEqual([changed, fresh.id]);
    expect(livePayload(events[0]).status).toBe("okundu");
    expect(events[1].payload).toEqual({
      userId,
      insightId: fresh.id,
      deleted: false,
      type: "tekrar_birikimi",
      severity: "bilgi",
      status: "aktif",
      title: "Tekrar birikiyor",
      body: "Bekleyen tekrar sayısı arttı.",
      subjectId: null,
      topicId: null,
      createdAt: "2026-04-03T00:00:00.000000Z",
    });
    expect(events.some((e) => e.payload.insightId === same)).toBe(false);
    await expectSnapshotEqualsReplay(userId);
  });

  it("§6 — every replaced insight NOT written back leaves the stream as a TOMBSTONE (whatever its last status, archived too), never as its last state re-published", async () => {
    const userId = randomUUID();
    const { id: gone } = await repo.createInsight(userId, signal("gone"));
    const { id: goneArchived } = await repo.createInsight(userId, signal("gone-archived", { status: "arsiv" }));
    const { id: goneRead } = await repo.createInsight(userId, signal("gone-read", { status: "okundu" }));
    const events = await emittedBy(userId, () => repo.importBackup(userId, { insights: [] }));
    // tombstones only (exactly { userId, insightId, deleted: true }), ascending by insightId
    expect(events.map((e) => e.payload)).toEqual(
      [gone, goneArchived, goneRead].sort().map((insightId) => ({ userId, insightId, deleted: true })),
    );
    for (const e of events) expect(Object.keys(e.payload).sort()).toEqual(["deleted", "insightId", "userId"]);
    expect(events.some((e) => !e.payload.deleted && livePayload(e).status === "arsiv")).toBe(false);
    expect(await repo.listInsights(userId)).toEqual([]);
    expect((await repo.getInsightSnapshot({ userId })).insights).toEqual([]);
    await expectSnapshotEqualsReplay(userId);
  });

  it("§6 — tombstones exactly the rows the restore's DELETE removed: written-back rows emit no tombstone, other learners' rows are untouched and their streams silent", async () => {
    const userId = randomUUID();
    const other = randomUUID();
    const { id: kept } = await repo.createInsight(userId, signal("kept", { createdAt: "2026-04-01T00:00:00.000Z" }));
    const { id: removed } = await repo.createInsight(userId, signal("removed", { createdAt: "2026-04-02T00:00:00.000Z" }));
    const { id: theirs } = await repo.createInsight(other, signal("theirs"));
    const backup = (await repo.exportBackup(userId)).insights.filter((i) => i.id === kept);
    const fresh = dto(userId, { createdAt: "2026-04-03T00:00:00.000Z" });
    const otherStream = await streamRow(other);
    const events = await emittedBy(userId, () => repo.importBackup(userId, { insights: [...backup, fresh] }));
    // first the tombstone of the removed row, then the live state of the new one; `kept` (written back unchanged) is silent
    expect(events.map((e) => e.payload)).toEqual([{ userId, insightId: removed, deleted: true }, await sourceInsightState(fresh.id)]);
    expect(await streamRow(other)).toBe(otherStream);
    expect((await repo.getInsight(other, theirs))?.userId).toBe(other);
    await expectSnapshotEqualsReplay(userId);
  });

  it("§6 — a removed insight that is re-created later with the same id comes back as a live state after its tombstone", async () => {
    const userId = randomUUID();
    const { id } = await repo.createInsight(userId, signal("again"));
    const backup = (await repo.exportBackup(userId)).insights;
    const removedEvents = await emittedBy(userId, () => repo.importBackup(userId, { insights: [] }));
    expect(removedEvents.map((e) => e.payload)).toEqual([{ userId, insightId: id, deleted: true }]);
    const restored = await emittedBy(userId, () => repo.importBackup(userId, { insights: backup }));
    expect(restored.map((e) => e.payload)).toEqual([await sourceInsightState(id)]);
    await expectSnapshotEqualsReplay(userId);
  });

  it("an empty backup into an empty slice emits nothing and creates no stream row", async () => {
    const userId = randomUUID();
    expect(await emittedBy(userId, () => repo.importBackup(userId, { insights: [] }))).toEqual([]);
    expect(await streamRow(userId)).toBe(0);
  });

  it("a refused restore (a type outside the CHECK) rolls back: no event, no sequence, old insights kept", async () => {
    const userId = randomUUID();
    const { id } = await repo.createInsight(userId, signal("kept"));
    await expect(
      repo.importBackup(userId, { insights: [dto(userId), dto(userId, { type: "bilinmeyen" as unknown as InsightType })] }),
    ).rejects.toThrow();
    expect(await outboxCount(userId)).toBe(1);
    expect(await streamRow(userId)).toBe(1);
    expect(await repo.getInsight(userId, id)).not.toBeNull();
  });

  it("OWNER IMMUTABILITY (§6) — an insight id held by ANOTHER learner rejects the WHOLE import (409 CONFLICT, INSIGHT_OWNERSHIP_CONFLICT); nothing changes, no sequence anywhere", async () => {
    const owner = randomUUID();
    const importer = randomUUID();
    const { id } = await repo.createInsight(owner, signal("theirs"));
    const ownerState = await sourceInsightState(id);
    const { id: mine } = await repo.createInsight(importer, signal("mine"));
    const err = (await repo
      .importBackup(importer, { insights: [dto(importer), dto(importer, { id, title: "Alınan içgörü" })] })
      .then(
        () => undefined,
        (e: unknown) => e,
      )) as { statusCode?: number; code?: string; message?: string; details?: Array<{ code?: string }> } | undefined;
    expect(err, "the import must be refused").toBeDefined();
    expect(err?.statusCode).toBe(409);
    expect(err?.code).toBe("CONFLICT");
    expect(err?.details?.[0]?.code).toBe(INSIGHT_OWNERSHIP_CONFLICT_CODE);
    expect(JSON.stringify(err?.details)).not.toContain(id);
    expect(JSON.stringify(err?.details)).not.toContain(owner);
    // the owner keeps the insight exactly; the importer keeps their old slice (the delete rolled back too)
    expect(await sourceInsightState(id)).toEqual(ownerState);
    expect((await repo.listInsights(importer)).map((i) => i.id)).toEqual([mine]);
    expect(await streamRow(owner)).toBe(1);
    expect(await streamRow(importer)).toBe(1);
    expect(await outboxCount(owner)).toBe(1);
    expect(await outboxCount(importer)).toBe(1);
  });

  it("OWNER IMMUTABILITY (§6) — an id repeated INSIDE one import (the importer's own row) is not a conflict: the last copy wins", async () => {
    const userId = randomUUID();
    const id = randomUUID();
    const events = await emittedBy(userId, () =>
      repo.importBackup(userId, { insights: [dto(userId, { id, title: "İlk" }), dto(userId, { id, title: "Son" })] }),
    );
    expect(events.map((e) => e.payload)).toEqual([await sourceInsightState(id)]);
    expect(events[0].payload).toMatchObject({ insightId: id, title: "Son" });
    await expectSnapshotEqualsReplay(userId);
  });

  it("OWNER IMMUTABILITY (§6) — the in-memory repository applies the same refusal before changing anything", async () => {
    const memory = new InMemoryInsightsRepository();
    const owner = randomUUID();
    const importer = randomUUID();
    const theirs = await memory.createInsight(owner, signal("theirs"));
    const mine = await memory.createInsight(importer, signal("mine"));
    const err = (await memory.importBackup(importer, { insights: [dto(importer, { id: theirs.id })] }).then(
      () => undefined,
      (e: unknown) => e,
    )) as { statusCode?: number; details?: Array<{ code?: string }> } | undefined;
    expect(err?.statusCode).toBe(409);
    expect(err?.details?.[0]?.code).toBe(INSIGHT_OWNERSHIP_CONFLICT_CODE);
    expect((await memory.getInsight(owner, theirs.id))?.userId).toBe(owner);
    expect((await memory.listInsights(importer)).map((i) => i.id)).toEqual([mine.id]);
  });
});

describe("W4-N producer — atomicity (the event, the sequence and the write commit or roll back together)", () => {
  /**
   * A failure AFTER the event was emitted — at COMMIT, from a DEFERRED constraint trigger on `insights` — must take the
   * already-inserted outbox row down with the write. It could only survive if the event had been written outside the
   * write transaction (another connection / an autocommit statement).
   */
  async function withCommitTimeFailure(run: () => Promise<void>): Promise<void> {
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4n_test_fail_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (TG_OP = 'DELETE' AND OLD.body = 'w4n-fail-at-commit') OR (TG_OP <> 'DELETE' AND NEW.body = 'w4n-fail-at-commit') THEN
          RAISE EXCEPTION 'w4n-fail-at-commit: injected commit-time failure';
        END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4n_test_fail_at_commit ON insights`);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w4n_test_fail_at_commit AFTER INSERT OR UPDATE OR DELETE ON insights
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w4n_test_fail_at_commit()
    `);
    try {
      await run();
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4n_test_fail_at_commit ON insights`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4n_test_fail_at_commit()`);
    }
  }

  it("createInsight: a commit-time failure leaves no outbox row, no insight and no consumed sequence", async () => {
    const userId = randomUUID();
    await withCommitTimeFailure(async () => {
      await expect(repo.createInsight(userId, signal("f", { body: "w4n-fail-at-commit" }))).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(0);
    expect(await streamRow(userId)).toBe(0);
    expect(await repo.listInsights(userId)).toEqual([]);
    const ok = await emittedBy(userId, () => repo.createInsight(userId, signal("f")));
    expect(ok.map((e) => e.aggregateVersion)).toEqual([1]);
  });

  it("reconcileInsights: a commit-time failure leaves neither the resolve nor the insert nor any event", async () => {
    const userId = randomUUID();
    await repo.reconcileInsights(userId, { signals: [signal("a")], evaluatedTopicIds: ["a"] });
    await withCommitTimeFailure(async () => {
      await expect(
        repo.reconcileInsights(userId, { signals: [signal("b", { body: "w4n-fail-at-commit" })], evaluatedTopicIds: ["a", "b"] }),
      ).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(1);
    expect(await readInsightStreamSequence(db.sql, userId)).toBe(1);
    expect((await repo.listInsights(userId)).map((i) => i.status)).toEqual(["aktif"]);
  });

  it("markInsightRead and archiveInsight: a commit-time failure leaves no event and the status unchanged", async () => {
    const userId = randomUUID();
    const { id } = await repo.createInsight(userId, signal("m", { body: "w4n-fail-at-commit" }));
    await withCommitTimeFailure(async () => {
      await expect(repo.markInsightRead(userId, id)).rejects.toThrow(/w4n-fail-at-commit/);
      await expect(repo.archiveInsight(userId, id)).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(1);
    expect(await readInsightStreamSequence(db.sql, userId)).toBe(1);
    expect((await repo.getInsight(userId, id))?.status).toBe("aktif");
  });

  it("importBackup: a commit-time failure leaves no event at all and the old insights in place", async () => {
    const userId = randomUUID();
    const { id } = await repo.createInsight(userId, signal("i"));
    await withCommitTimeFailure(async () => {
      await expect(
        repo.importBackup(userId, { insights: [dto(userId), dto(userId, { body: "w4n-fail-at-commit" })] }),
      ).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(1);
    expect(await readInsightStreamSequence(db.sql, userId)).toBe(1);
    expect(await repo.getInsight(userId, id)).not.toBeNull();
  });

  it("an emitted event is invisible to another connection until the write commits (live PostgreSQL only)", async () => {
    if (db.engine !== "live-pg") {
      // PGlite is ONE embedded connection: no second session exists that could observe an uncommitted row. The
      // commit-time-failure tests above carry the same-transaction proof.
      console.info("[w4n-producer] uncommitted-visibility proof skipped: needs TEST_ANALYTICS_DATABASE_URL (a real PostgreSQL)");
      return;
    }
    const userId = randomUUID();
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4n_test_sleep_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.body = 'w4n-sleep-at-commit' THEN PERFORM pg_sleep(1.5); END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4n_test_sleep_at_commit ON insights`);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w4n_test_sleep_at_commit AFTER INSERT ON insights
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w4n_test_sleep_at_commit()
    `);
    try {
      const write = repo.createInsight(userId, signal("s", { body: "w4n-sleep-at-commit" }));
      await new Promise((r) => setTimeout(r, 500));
      expect(await outboxCount(userId)).toBe(0);
      await write;
      expect(await outboxCount(userId)).toBe(1);
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4n_test_sleep_at_commit ON insights`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4n_test_sleep_at_commit()`);
    }
  });
});

describe("W4-N producer — legacy rows degrade instead of blocking (lesson (a))", () => {
  /** Out-of-band legacy values the owner columns accept; written with raw SQL (no entry point produces them). */
  async function legacyInsight(userId: string, set: string): Promise<string> {
    const { id } = await repo.createInsight(userId, signal(`legacy-${randomUUID()}`));
    await db.sql.unsafe(`UPDATE insights SET ${set} WHERE id = '${id}'`);
    return id;
  }

  async function storedRow(id: string) {
    const [row] = await db.sql<{ title: string; body: string; subject_id: string | null; created_at: string }[]>`
      SELECT title, body, subject_id, created_at::text AS created_at FROM insights WHERE id = ${id}::uuid
    `;
    return row;
  }

  it("over-long title / body travel as their first 200 / 2000 code points (never splitting a surrogate pair); the stored text is untouched", async () => {
    const userId = randomUUID();
    const title = "🧮".repeat(150) + "a".repeat(100); // 250 code points, 400 UTF-16 units
    const body = "ş".repeat(1999) + "😀".repeat(5); // 2004 code points
    const id = await legacyInsight(userId, `title = '${title}', body = '${body}'`);
    const [event] = await emittedBy(userId, () => repo.markInsightRead(userId, id));
    expect(livePayload(event).title).toBe("🧮".repeat(150) + "a".repeat(50));
    expect(livePayload(event).body).toBe("ş".repeat(1999) + "😀");
    expect(event.payload).toEqual(await sourceInsightState(id));
    expect((await storedRow(id)).title).toBe(title);
  });

  it("an empty title / body travels as the placeholder; an over-long key travels as null; an empty key travels unchanged", async () => {
    const userId = randomUUID();
    const longKey = "k".repeat(129);
    const id = await legacyInsight(userId, `title = '', body = '', subject_id = '${longKey}', topic_id = ''`);
    const [event] = await emittedBy(userId, () => repo.archiveInsight(userId, id));
    expect(event.payload).toMatchObject({ title: UNTITLED, body: NO_BODY, subjectId: null, topicId: "", status: "arsiv" });
    expect(event.payload).toEqual(await sourceInsightState(id));
    const stored = await storedRow(id);
    expect([stored.title, stored.body, stored.subject_id]).toEqual(["", "", longKey]);
  });

  it("a key of exactly 128 code points (four-byte) is carried unchanged", async () => {
    const userId = randomUUID();
    const key = "\u{1D538}".repeat(128);
    const id = await legacyInsight(userId, `topic_id = '${key}'`);
    const [event] = await emittedBy(userId, () => repo.markInsightRead(userId, id));
    expect(livePayload(event).topicId).toBe(key);
  });

  it("a created_at outside 0001–9999 (infinity, year 12000, BC, -infinity) never blocks a write: it travels clamped to the nearest bound", async () => {
    const userId = randomUUID();
    const cases: Array<[string, string]> = [
      ["'infinity'", "9999-12-31T23:59:59.999999Z"],
      ["'12000-06-01 00:00:00+00'", "9999-12-31T23:59:59.999999Z"],
      ["'0044-03-15 12:00:00+00 BC'", "0001-01-01T00:00:00.000000Z"],
      ["'-infinity'", "0001-01-01T00:00:00.000000Z"],
    ];
    for (const [stored, wire] of cases) {
      const id = await legacyInsight(userId, `created_at = ${stored}`);
      const [event] = await emittedBy(userId, () => repo.markInsightRead(userId, id));
      expect(livePayload(event).createdAt, stored).toBe(wire);
      expect(validateInsightChangedEvent(event), stored).toBe(true);
    }
    // the owner rows keep their stored values
    const values = await db.sql<{ v: string }[]>`SELECT created_at::text AS v FROM insights WHERE user_id = ${userId}::uuid`;
    expect(values.map((r) => r.v)).toEqual(expect.arrayContaining(["infinity", "-infinity"]));
    await expectSnapshotEqualsReplay(userId);
  });

  it("a mixed sequence of writes leaves one gapless stream whose LAST event per insight equals the insight's current state", async () => {
    const userId = randomUUID();
    await repo.reconcileInsights(userId, { signals: [signal("a"), signal("b"), signal("c")], evaluatedTopicIds: ["a", "b", "c"] });
    const all = await repo.listInsights(userId);
    await repo.markInsightRead(userId, all[0].id);
    await repo.archiveInsight(userId, all[1].id);
    await repo.reconcileInsights(userId, { signals: [signal("a"), signal("d")], evaluatedTopicIds: ["a", "b", "c", "d"] });
    await repo.upsertInsight(userId, signal("d", { body: "Güncellendi." }));
    await db.sql`UPDATE insights SET title = '' WHERE id = ${all[2].id}::uuid`;
    await repo.markInsightRead(userId, all[2].id);
    const events = await expectGaplessStream(userId);
    const last = new Map<string, InsightState>();
    for (const e of events) last.set(e.payload.insightId, e.payload);
    for (const [id, state] of last) {
      expect(state.deleted, id).toBe(false);
      expect(state, id).toEqual(await sourceInsightState(id));
    }
    await expectSnapshotEqualsReplay(userId);
  });
});

describe("W4-N producer — lineage", () => {
  it("a write stamps the caller's lineage; without one it is its own root (fresh correlation id, null causation)", async () => {
    const userId = randomUUID();
    const ctx = { correlationId: "w4n-corr-1", causationId: "w4n-cause-1", traceparent: null, tracestate: null };
    const [stamped] = await emittedBy(userId, () => repo.createInsight(userId, signal("l1"), { eventContext: ctx }));
    expect(stamped.correlationId).toBe("w4n-corr-1");
    expect(stamped.causationId).toBe("w4n-cause-1");
    expect(stamped.traceId).toBe("w4n-corr-1");

    const [root] = await emittedBy(userId, () => repo.createInsight(userId, signal("l2")));
    expect(root.correlationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(root.correlationId).not.toBe(userId);
    expect(root.causationId).toBeNull();
  });

  it("the HTTP routes thread the ingress lineage into read, archive, import and the internal reconcile", async () => {
    const userId = randomUUID();
    const token = "w4n-producer-jwt";
    const cronCredential = "synthetic-w4n-core-to-analytics-credential";
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(token, { sub: userId, role: "authenticated" });
    const app: AnalyticsAppInstance = createAnalyticsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-analytics-w4n-producer",
        serviceAuthCallersJson: JSON.stringify({ core: cronCredential }),
      },
      verifier,
      insightsRepository: repo,
    });
    try {
      const base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
      const call = async (method: string, path: string, body: unknown, n: string, headers: Record<string, string>) => {
        const res = await fetch(`${base}${path}`, {
          method,
          headers: {
            ...headers,
            ...(body === undefined ? {} : { "content-type": "application/json" }),
            [HEADER_CORRELATION_ID]: `w4n-http-corr-${n}`,
            [HEADER_CAUSATION_ID]: `w4n-http-cause-${n}`,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        expect(res.status, `${method} ${path}`).toBe(200);
        return res.json() as Promise<unknown>;
      };
      const user = { authorization: `Bearer ${token}` };
      const service = createServiceAuthHeaders({ callerId: "core", credential: cronCredential });

      const reconciled = await emittedBy(userId, () =>
        call("POST", "/v1/internal/insights/reconcile", { userId, signals: [signal("h1"), signal("h2")], evaluatedTopicIds: [] }, "1", service),
      );
      const [first, second] = reconciled.map((e) => e.payload.insightId);
      const read = await emittedBy(userId, () => call("POST", `/v1/insights/${first}/read`, undefined, "2", user));
      const archived = await emittedBy(userId, () => call("POST", `/v1/insights/${second}/archive`, undefined, "3", user));
      const imported = await emittedBy(userId, () => call("PUT", "/v1/insights/import", { insights: [dto(userId)] }, "4", user));

      expect(reconciled).toHaveLength(2);
      expect(read).toHaveLength(1);
      expect(archived).toHaveLength(1);
      // §6: a tombstone for each replaced insight (the `okundu` one and the archived one) + the new insight's live state
      expect(imported).toHaveLength(3);
      expect(imported.filter((e) => e.payload.deleted).map((e) => e.payload.insightId).sort()).toEqual([first, second].sort());
      for (const [events, n] of [[reconciled, "1"], [read, "2"], [archived, "3"], [imported, "4"]] as const) {
        for (const e of events) {
          expect(e.correlationId, n).toBe(`w4n-http-corr-${n}`);
          expect(e.causationId, n).toBe(`w4n-http-cause-${n}`);
        }
      }

      // a request refused by validation writes nothing and emits nothing
      const refused = await emittedBy(userId, async () => {
        const res = await fetch(`${base}/v1/insights/not-a-uuid/read`, { method: "POST", headers: user });
        expect(res.status).toBe(400);
      });
      expect(refused).toEqual([]);

      // §6: a restore that would take over another learner's insight is a 409 with the typed detail code; nothing moves
      const other = randomUUID();
      const { id: foreign } = await repo.createInsight(other, signal("foreign-http"));
      const conflict = await emittedBy(userId, async () => {
        const res = await fetch(`${base}/v1/insights/import`, {
          method: "PUT",
          headers: { ...user, "content-type": "application/json" },
          body: JSON.stringify({ insights: [dto(userId, { id: foreign })] }),
        });
        expect(res.status).toBe(409);
        const body = (await res.json()) as { error?: { code?: string; details?: Array<{ code?: string }> } } & {
          code?: string;
          details?: Array<{ code?: string }>;
        };
        expect(JSON.stringify(body)).toContain(INSIGHT_OWNERSHIP_CONFLICT_CODE);
        expect(JSON.stringify(body)).not.toContain(foreign);
      });
      expect(conflict).toEqual([]);
      expect((await repo.getInsight(other, foreign))?.userId).toBe(other);
    } finally {
      await app.close();
    }
  });
});
