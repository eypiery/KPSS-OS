/**
 * W6-M — the content-delivery backbone reader, over an in-memory `BackboneQueryPort` that models
 * `platform_event_backbone` with a visibility horizon (WAVE6_EXECUTION_BRIEF §4 W6-M; the PostgreSQL proofs of the same
 * properties are `platform-backbone-reader.live-pg.test.ts`, T12):
 *   - `(append_xid, event_id)` keyset order, the horizon filter (a late-committing lower xid is never skipped);
 *   - same-xid continuation (rows sharing one xid page by event id; a page never splits a transaction; > 500 rows in one
 *     transaction fails closed);
 *   - exact subscription, envelope validation (an invalid envelope throws — never a silent skip), dedupe by version id;
 *   - the wire `envelope` column is read, never `canonical_envelope` (R1-6(b)).
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BACKBONE_MAX_BATCH,
  BACKBONE_START_CURSOR,
  BackboneEnvelopeInvalidError,
  BackboneTransactionTooLargeError,
  BackboneVersionConflictError,
  createBackboneReaderOverPort,
  pollBackbone,
  type BackboneCursor,
  type BackboneQueryPort,
  type BackboneRow,
} from "../materializer/platform-backbone-reader";

const KE_TYPE = "knowledge_engine.content_version.published";
const QB_TYPE = "question_bank.question_version.published";

const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const hex64 = (n: number) => n.toString(16).padStart(64, "0");

function keEnvelope(eventId: string, versionN: number, artifactN: number, seq: number, contentHash = hex64(versionN)) {
  const artifactId = uuid("0000000b", artifactN);
  return {
    eventId,
    type: KE_TYPE,
    version: "1.0.0",
    occurredAt: "2026-11-18T00:00:00.000Z",
    traceId: "w6m-test",
    producer: "platform-knowledge-engine",
    payload: {
      contentVersionId: uuid("00000060", versionN),
      artifactKind: "block",
      artifactId,
      publishSequence: seq,
      legacySemver: "1.0.0",
      contentHash,
      origin: seq === 1 ? "MIGRATION_BASELINE" : "LEGACY_SHADOW",
      publishedAt: "2026-11-18T00:00:00.000000Z",
      publishedAtSource: seq === 1 ? "MIGRATION_TIME" : "LEGACY_FACT",
    },
    correlationId: "w6m-test",
    causationId: null,
    aggregateType: "knowledge_engine_artifact",
    aggregateId: artifactId,
    aggregateVersion: seq,
  };
}

function qbEnvelope(eventId: string, versionN: number, questionN: number) {
  const questionId = uuid("0000000a", questionN);
  return {
    eventId,
    type: QB_TYPE,
    version: "1.0.0",
    occurredAt: "2026-11-18T00:00:00.000Z",
    traceId: "w6m-test",
    producer: "platform-question-bank",
    payload: {
      questionVersionId: uuid("0000000f", versionN),
      questionId,
      publishSequence: 1,
      origin: "MIGRATION_BASELINE",
      subject: "tarih",
      difficulty: null,
      conceptIds: [],
      optionIds: [uuid("0000000e", versionN * 10 + 1), uuid("0000000e", versionN * 10 + 2)],
      examMappings: [],
      rationaleReleasePolicy: "NEVER",
      contentHash: hex64(9000 + versionN),
      publishedAt: "2026-11-18T00:00:00.000000Z",
    },
    correlationId: "w6m-test",
    causationId: null,
    aggregateType: "question_bank_question",
    aggregateId: questionId,
    aggregateVersion: 1,
  };
}

interface FakeRow extends BackboneRow {
  readonly xid: bigint;
}

/** In-memory platform_event_backbone with a movable visibility horizon (rows with xid >= horizon are "in flight"). */
class FakeBackbone implements BackboneQueryPort {
  rows: FakeRow[] = [];
  horizon = BigInt("1000000000");
  queries = 0;

  add(eventType: string, xid: number, eventId: string, envelope: unknown): void {
    this.rows.push({ eventType, appendXid: String(xid), xid: BigInt(xid), eventId, envelopeJson: JSON.stringify(envelope) });
  }

  private static after(r: FakeRow, cursor: BackboneCursor): boolean {
    const x = BigInt(cursor.appendXid);
    return r.xid > x || (r.xid === x && r.eventId > cursor.eventId);
  }

  private static order(a: FakeRow, b: FakeRow): number {
    return a.xid < b.xid ? -1 : a.xid > b.xid ? 1 : a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0;
  }

  private strip = (r: FakeRow): BackboneRow => ({ eventType: r.eventType, appendXid: r.appendXid, eventId: r.eventId, envelopeJson: r.envelopeJson });

  async selectSettledAfter(eventType: string, cursor: BackboneCursor, limit: number): Promise<BackboneRow[]> {
    this.queries++;
    return this.rows
      .filter((r) => r.eventType === eventType && FakeBackbone.after(r, cursor) && r.xid < this.horizon)
      .sort(FakeBackbone.order)
      .slice(0, limit)
      .map(this.strip);
  }

  async selectSameXidAfter(eventType: string, appendXid: string, afterEventId: string, limit: number): Promise<BackboneRow[]> {
    this.queries++;
    return this.rows
      .filter((r) => r.eventType === eventType && r.appendXid === appendXid && r.eventId > afterEventId)
      .sort(FakeBackbone.order)
      .slice(0, limit)
      .map(this.strip);
  }

  async countAfter(eventType: string, cursor: BackboneCursor): Promise<number> {
    return this.rows.filter((r) => r.eventType === eventType && FakeBackbone.after(r, cursor)).length;
  }
}

const eid = (n: number) => uuid("e0000000", n);

describe("W6-M platform backbone reader (in-memory port)", () => {
  it("drains both subscribed types in (append_xid, event_id) order with validated, typed events and advanced cursors", async () => {
    const db = new FakeBackbone();
    db.add(KE_TYPE, 20, eid(3), keEnvelope(eid(3), 3, 3, 1));
    db.add(KE_TYPE, 10, eid(2), keEnvelope(eid(2), 2, 2, 1));
    db.add(KE_TYPE, 10, eid(1), keEnvelope(eid(1), 1, 1, 1));
    db.add(QB_TYPE, 15, eid(9), qbEnvelope(eid(9), 9, 9));
    db.add("knowledge_engine.legacy.mutation_recorded", 11, eid(50), { anything: true }); // not subscribed: never read

    const reader = createBackboneReaderOverPort(db);
    const read = await reader.readSince(null);
    expect(read.events.map((e) => e.eventId)).toEqual([eid(1), eid(2), eid(3), eid(9)]);
    expect(read.events.map((e) => e.eventType)).toEqual([KE_TYPE, KE_TYPE, KE_TYPE, QB_TYPE]);
    expect(read.events[0]).toMatchObject({ versionId: uuid("00000060", 1), artifactId: uuid("0000000b", 1), publishSequence: 1, contentHash: hex64(1) });
    expect(read.events[3]).toMatchObject({ versionId: uuid("0000000f", 9), artifactId: uuid("0000000a", 9), publishSequence: 1 });
    expect(read.cursors).toEqual({
      [KE_TYPE]: { appendXid: "20", eventId: eid(3) },
      [QB_TYPE]: { appendXid: "15", eventId: eid(9) },
    });
    expect(read.rowsRead).toBe(4);

    // replay from the returned cursors reads nothing new
    const replay = await reader.readSince(read.cursors);
    expect(replay.events).toEqual([]);
    expect(replay.rowsRead).toBe(0);
    expect(replay.cursors).toEqual(read.cursors);
  });

  it("never skips a late-committing LOWER append_xid (horizon filter)", async () => {
    const db = new FakeBackbone();
    db.add(KE_TYPE, 5, eid(5), keEnvelope(eid(5), 5, 5, 1)); // transaction 5 still running
    db.add(KE_TYPE, 6, eid(6), keEnvelope(eid(6), 6, 6, 1)); // transaction 6 committed first
    db.horizon = BigInt(5); // xmin = 5: nothing at or above 5 is settled
    const reader = createBackboneReaderOverPort(db);

    const first = await reader.readSince(null);
    expect(first.events).toEqual([]); // xid 6 is NOT returned ahead of the in-flight xid 5
    expect(first.cursors).toEqual({});
    expect(await reader.backlog(KE_TYPE, null)).toBe(2); // backlog has no horizon: it cannot report zero

    db.horizon = BigInt(7); // transaction 5 commits
    const second = await reader.readSince(first.cursors);
    expect(second.events.map((e) => e.eventId)).toEqual([eid(5), eid(6)]);
  });

  it("pages rows sharing one append_xid by event_id and never splits a transaction", async () => {
    const db = new FakeBackbone();
    for (const n of [3, 1, 2]) db.add(KE_TYPE, 42, eid(n), keEnvelope(eid(n), n, n, 1));
    db.add(KE_TYPE, 43, eid(4), keEnvelope(eid(4), 4, 4, 1));

    // limit 2 ends inside xid 42 → the transaction is completed (3 rows), xid 43 waits
    const page = await pollBackbone(db, KE_TYPE, BACKBONE_START_CURSOR, 2);
    expect(page.map((r) => r.eventId)).toEqual([eid(1), eid(2), eid(3)]);

    // a cursor in the middle of xid 42 continues by event_id (same-xid continuation)
    const rest = await pollBackbone(db, KE_TYPE, { appendXid: "42", eventId: eid(1) });
    expect(rest.map((r) => r.eventId)).toEqual([eid(2), eid(3), eid(4)]);
  });

  it("leaves a transaction that does not fit whole for the next poll, and fails closed on one > 500 rows", async () => {
    const db = new FakeBackbone();
    const big = BACKBONE_MAX_BATCH - 1;
    for (let n = 1; n <= big; n++) db.add(KE_TYPE, 1, eid(n), keEnvelope(eid(n), n, n, 1));
    for (let n = big + 1; n <= big + 3; n++) db.add(KE_TYPE, 2, eid(n), keEnvelope(eid(n), n, n, 1));
    const page = await pollBackbone(db, KE_TYPE, BACKBONE_START_CURSOR);
    expect(page).toHaveLength(big);
    expect(new Set(page.map((r) => r.appendXid))).toEqual(new Set(["1"]));
    const next = await pollBackbone(db, KE_TYPE, { appendXid: "1", eventId: page[page.length - 1]!.eventId });
    expect(next.map((r) => r.appendXid)).toEqual(["2", "2", "2"]);

    const huge = new FakeBackbone();
    for (let n = 1; n <= BACKBONE_MAX_BATCH + 1; n++) huge.add(KE_TYPE, 7, eid(n), keEnvelope(eid(n), n, n, 1));
    await expect(pollBackbone(huge, KE_TYPE, BACKBONE_START_CURSOR)).rejects.toBeInstanceOf(BackboneTransactionTooLargeError);
    await expect(createBackboneReaderOverPort(huge).readSince(null)).rejects.toBeInstanceOf(BackboneTransactionTooLargeError);
  });

  it("an invalid envelope is an error naming the row — never a silent skip", async () => {
    const cases: Array<[string, (db: FakeBackbone) => void]> = [
      ["schema-invalid payload", (db) => db.add(KE_TYPE, 1, eid(1), { ...keEnvelope(eid(1), 1, 1, 1), payload: { contentVersionId: "x" } })],
      ["eventId differs from the row", (db) => db.add(KE_TYPE, 1, eid(1), keEnvelope(eid(2), 1, 1, 1))],
      ["wrong version major", (db) => db.add(QB_TYPE, 1, eid(1), { ...qbEnvelope(eid(1), 1, 1), version: "2.0.0" })],
      [
        "not JSON",
        (db) => db.rows.push({ eventType: KE_TYPE, appendXid: "1", xid: BigInt(1), eventId: eid(1), envelopeJson: "{not json" }),
      ],
    ];
    for (const [name, seed] of cases) {
      const db = new FakeBackbone();
      db.add(KE_TYPE, 0, eid(100), keEnvelope(eid(100), 100, 100, 1)); // a valid row before it
      seed(db);
      const error = await createBackboneReaderOverPort(db)
        .readSince(null)
        .then(() => null, (e: unknown) => e);
      expect(error, name).toBeInstanceOf(BackboneEnvelopeInvalidError);
      expect((error as BackboneEnvelopeInvalidError).eventId, name).toBe(eid(1));
    }
  });

  it("dedupes by version id (C25): an identical redelivery under a new event id is dropped, a different identity throws", async () => {
    const db = new FakeBackbone();
    db.add(KE_TYPE, 1, eid(1), keEnvelope(eid(1), 1, 1, 1));
    db.add(KE_TYPE, 2, eid(2), keEnvelope(eid(2), 1, 1, 1)); // same version, new event id
    const read = await createBackboneReaderOverPort(db).readSince(null);
    expect(read.events.map((e) => e.eventId)).toEqual([eid(1)]);
    expect(read.duplicatesDropped).toBe(1);
    expect(read.cursors[KE_TYPE]).toEqual({ appendXid: "2", eventId: eid(2) });

    db.add(KE_TYPE, 3, eid(3), keEnvelope(eid(3), 1, 1, 1, hex64(77))); // same version id, different content hash
    await expect(createBackboneReaderOverPort(db).readSince(null)).rejects.toBeInstanceOf(BackboneVersionConflictError);
  });

  it("refuses an unsubscribed type or a malformed cursor", async () => {
    const reader = createBackboneReaderOverPort(new FakeBackbone());
    await expect(reader.readSince({ "knowledge_engine.legacy.mutation_recorded": BACKBONE_START_CURSOR } as never)).rejects.toThrow(/not a subscribed event type/);
    await expect(reader.readSince({ [KE_TYPE]: { appendXid: "-1", eventId: eid(1) } })).rejects.toThrow(/cursor/);
    await expect(reader.poll(KE_TYPE, { appendXid: "1", eventId: "not-a-uuid" })).rejects.toThrow(/cursor/);
  });

  it("reads the wire `envelope` column, never `canonical_envelope` (R1-6(b)), with SELECT-only bound-parameter SQL", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../materializer/platform-backbone-reader.ts"), "utf8");
    const sqlBlocks = [...source.matchAll(/sql<[^>]*>`([^`]*)`/g)].map((m) => m[1]!);
    expect(sqlBlocks).toHaveLength(3);
    for (const sql of sqlBlocks) {
      expect(sql).not.toMatch(/canonical_envelope/);
      expect(sql).toMatch(/^\s*SELECT\b/);
      expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE)\b/i);
    }
    expect(sqlBlocks.filter((s) => /envelope::text AS envelope_json/.test(s))).toHaveLength(2);
    expect(sqlBlocks[0]).toMatch(/append_xid < pg_snapshot_xmin\(pg_current_snapshot\(\)\)/);
    expect(sqlBlocks[0]).toMatch(/ORDER BY append_xid, event_id/);
  });
});
