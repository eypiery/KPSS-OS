/**
 * @fileoverview W4-N — the Progress PRODUCER of `review.item.changed` v1 (docs/architecture/W4N_REMAINING_TILE_SOURCES.md
 * §1).
 *
 * Proves, against the real PostgreSQL repository (embedded PGlite under `npm test`, a live PostgreSQL when
 * `TEST_PROGRESS_DATABASE_URL` is set), that EVERY review-item write path — createSrItem, setTopicCompleted,
 * createWrongAnswer, recordReview, deleteWrongAnswer (tombstones for the items its cascade removes, including items of
 * ANOTHER learner linked to the wrong answer) and importBackup (net difference, removed items as tombstones) — emits,
 * in its OWN transaction, exactly one strictly valid event per changed review item on the learner's gapless
 * `learner_review_items` stream (separate from the study-session stream), emits NOTHING when nothing changed, rolls
 * the event, the sequence and the write back together (commit-time failure), stamps the request lineage, and that
 * legacy rows the contract cannot carry degrade instead of blocking a write. Synthetic learners only.
 *
 * The expected states are NEVER built with the production row mapper (`events/review-item-state.ts`): they are
 * hand-written fixture objects (inputs, ladder steps and dates computed by hand here), so a wrong field mapping in the
 * producer fails here.
 */

import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  REVIEW_ITEM_CHANGED_AGGREGATE_TYPE,
  REVIEW_ITEM_CHANGED_EVENT_TYPE,
  REVIEW_ITEM_CHANGED_PRODUCER,
  validateReviewItemChangedEvent,
  type ProgressImportRequest,
  type ReviewItemChangedEvent,
  type ReviewItemLiveState,
  type ReviewItemState,
  type SrItemDto,
} from "@kpss/contracts";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import type { ProgressRepositories } from "../domain/types.js";
import { emitReviewItemChanges } from "../events/review-item-change-emitter.js";
import { createRootStudySessionEventContext } from "../events/event-write-context.js";
import {
  REVIEW_ITEM_OWNER_RETRY_ATTEMPTS,
  ReviewItemOwnerSetChangedError,
  assertReviewItemOwnersLocked,
  lockReviewItemStream,
  readReviewItemStreamSequence,
  withReviewItemOwnerRetry,
} from "../events/review-item-stream.js";
import { REVIEW_ITEM_OWNERSHIP_CONFLICT_CODE, WRONG_ANSWER_OWNERSHIP_CONFLICT_CODE } from "../domain/review-item-import.js";

const LIVE = Boolean(process.env.TEST_PROGRESS_DATABASE_URL);
const REPO_SCAN_TIMEOUT_MS = 120_000;

let db: TestPostgresInstance;
let repos: ProgressRepositories;

beforeAll(async () => {
  db = await createTestProgressDatabase();
  repos = createPostgresProgressRepositories(db.sql);
});

afterAll(async () => {
  await db?.close();
});

// ---------------------------------------------------------------------------------------------------------
// helpers (independent of the production mapper)
// ---------------------------------------------------------------------------------------------------------

function parseEnvelope<T>(raw: unknown): T {
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
}

/** UTC date + n days, computed here (not with the production ladder helper). */
function utcPlusDays(days: number, from = new Date()): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Every review-item event of the learner, in stream order (the redundant source columns agree with the envelope). */
async function eventsOf(userId: string): Promise<ReviewItemChangedEvent[]> {
  const rows = await db.sql<
    { envelope: unknown; event_type: string; aggregate_type: string; aggregate_id: string; contract_version: string }[]
  >`
    SELECT envelope, event_type, aggregate_type, aggregate_id, contract_version
    FROM domain_outbox WHERE event_type = 'review.item.changed' AND aggregate_id = ${userId}
  `;
  return rows
    .map((r) => {
      const env = parseEnvelope<ReviewItemChangedEvent>(r.envelope);
      expect(r.event_type).toBe(env.type);
      expect(r.aggregate_type).toBe(env.aggregateType);
      expect(r.aggregate_id).toBe(env.aggregateId);
      expect(r.contract_version).toBe(env.version);
      return env;
    })
    .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

async function streamRow(userId: string): Promise<number> {
  const rows = await db.sql<{ last_sequence: unknown }[]>`SELECT last_sequence FROM review_item_stream WHERE user_id = ${userId}::uuid`;
  return rows.length === 0 ? 0 : Number(rows[0].last_sequence);
}

/** Assert the learner's WHOLE stream is gapless 1..N, strictly valid, keyed by the learner; the stream row equals N. */
async function expectGaplessStream(userId: string): Promise<ReviewItemChangedEvent[]> {
  const events = await eventsOf(userId);
  events.forEach((e, i) => {
    expect(validateReviewItemChangedEvent(e), `event #${i + 1} strictly valid`).toBe(true);
    expect(e.aggregateVersion).toBe(i + 1);
    expect(e.type).toBe(REVIEW_ITEM_CHANGED_EVENT_TYPE);
    expect(e.version).toBe("1.0.0");
    expect(e.producer).toBe(REVIEW_ITEM_CHANGED_PRODUCER);
    expect(e.aggregateType).toBe(REVIEW_ITEM_CHANGED_AGGREGATE_TYPE);
    expect(e.aggregateId).toBe(userId);
    expect(e.payload.userId).toBe(userId);
  });
  expect(await streamRow(userId)).toBe(events.length);
  return events;
}

/** The events a write emitted: everything after the stream position captured before it. */
async function emittedBy(userId: string, write: () => Promise<unknown>): Promise<ReviewItemChangedEvent[]> {
  const before = await streamRow(userId);
  await write();
  const all = await expectGaplessStream(userId);
  return all.filter((e) => e.aggregateVersion > before);
}

async function outboxCount(userId: string): Promise<number> {
  const [row] = await db.sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM domain_outbox WHERE event_type = 'review.item.changed' AND aggregate_id = ${userId}
  `;
  return Number(row.n);
}

async function itemIds(userId: string): Promise<string[]> {
  const rows = await db.sql<{ id: string }[]>`SELECT id FROM sr_items WHERE user_id = ${userId}::uuid ORDER BY id`;
  return rows.map((r) => String(r.id));
}

/** A complete snapshot (all pages). */
async function snapshotAll(userId: string, limit = 2): Promise<{ w: number; items: ReviewItemLiveState[] }> {
  const items: ReviewItemLiveState[] = [];
  let cursor: string | undefined;
  let w: number | undefined;
  do {
    const page = await repos.reviewItemSource!.getReviewItemSnapshot({ userId, cursor, limit });
    if (w === undefined) w = page.streamSequence;
    else expect(page.streamSequence).toBe(w);
    items.push(...page.reviewItems);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return { w: w ?? 0, items };
}

/** Replay the whole stream into live states (tombstones delete), in snapshot order. */
function replay(events: readonly ReviewItemChangedEvent[]): ReviewItemLiveState[] {
  const byId = new Map<string, ReviewItemLiveState>();
  for (const e of events) {
    if (e.payload.deleted) byId.delete(e.payload.reviewItemId);
    else byId.set(e.payload.reviewItemId, e.payload);
  }
  return [...byId.values()].sort((a, b) =>
    a.nextReviewDate !== b.nextReviewDate ? (a.nextReviewDate < b.nextReviewDate ? -1 : 1) : a.reviewItemId < b.reviewItemId ? -1 : 1,
  );
}

/** snapshot @ W == replay(1..W) — the stream and the snapshot always agree. */
async function expectSnapshotEqualsReplay(userId: string): Promise<void> {
  const events = await expectGaplessStream(userId);
  const snap = await snapshotAll(userId);
  expect(snap.w).toBe(events.length);
  expect(snap.items).toEqual(replay(events));
}

function live(over: Partial<ReviewItemLiveState> & Pick<ReviewItemLiveState, "userId" | "reviewItemId">): ReviewItemLiveState {
  return {
    deleted: false,
    refType: "konu",
    topicId: null,
    wrongAnswerId: null,
    currentStep: 1,
    nextReviewDate: "2026-09-10",
    status: "aktif",
    lapseCount: 0,
    ...over,
  };
}

function tomb(userId: string, reviewItemId: string): ReviewItemState {
  return { userId, reviewItemId, deleted: true };
}

function wrongAnswer(over: Partial<{ topicId: string; mistakeReason: string }> = {}) {
  return {
    subjectId: "matematik",
    topicId: over.topicId ?? "temel-kavramlar",
    mistakeReason: over.mistakeReason ?? "işlem hatası",
    correctReasoning: "önce parantez",
    difficulty: "orta" as const,
    tags: [],
  };
}

function srDto(userId: string, over: Partial<SrItemDto> = {}): SrItemDto {
  return {
    id: randomUUID(),
    userId,
    refType: "konu",
    topicId: "temel-kavramlar",
    wrongAnswerId: null,
    currentStep: 1,
    nextReviewDate: "2026-09-10",
    status: "aktif",
    lapseCount: 0,
    createdAt: "2026-09-01T08:00:00.000Z",
    ...over,
  };
}

async function expectError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (e) {
    return e;
  }
  throw new Error("expected the promise to reject");
}

// ---------------------------------------------------------------------------------------------------------
describe("W4-N producer — the learner review-item stream (a SECOND stream of the Progress database)", () => {
  it("review_item_stream is user-keyed state: user_id PK, last_sequence BIGINT, a >= 0 CHECK, no FK", async () => {
    const cols = await db.sql`
      SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'review_item_stream' ORDER BY ordinal_position
    `;
    expect(cols.map((c) => [String(c.column_name), String(c.data_type)])).toEqual([
      ["user_id", "uuid"],
      ["last_sequence", "bigint"],
    ]);
    const fks = await db.sql`
      SELECT 1 FROM information_schema.table_constraints WHERE table_name = 'review_item_stream' AND constraint_type = 'FOREIGN KEY'
    `;
    expect(fks).toHaveLength(0);
    await expectError(db.sql`INSERT INTO review_item_stream (user_id, last_sequence) VALUES (${randomUUID()}::uuid, -1)`);
  });

  it("is independent of the study-session stream in both directions", async () => {
    const u = randomUUID();
    await repos.studySessions.createStudySession(u, {
      subjectId: "matematik",
      topicId: "temel-kavramlar",
      questionCount: 10,
      correct: 8,
      wrong: 1,
      blank: 1,
      date: "2026-09-08",
    });
    expect(await streamRow(u)).toBe(0);
    await repos.sr.createSrItem(u, { refType: "konu", topicId: "temel-kavramlar", nextReviewDate: "2026-09-10" });
    expect(await streamRow(u)).toBe(1);
    const [ss] = await db.sql`SELECT last_sequence FROM study_session_stream WHERE user_id = ${u}::uuid`;
    expect(Number(ss.last_sequence)).toBe(1);
  });

  it("learners are independent; each write is exactly one more sequence", async () => {
    const a = randomUUID();
    const b = randomUUID();
    await repos.sr.createSrItem(a, { refType: "konu", topicId: "t1", nextReviewDate: "2026-09-10" });
    await repos.sr.createSrItem(a, { refType: "konu", topicId: "t2", nextReviewDate: "2026-09-11" });
    await repos.sr.createSrItem(b, { refType: "konu", topicId: "t3", nextReviewDate: "2026-09-12" });
    expect((await expectGaplessStream(a)).map((e) => e.aggregateVersion)).toEqual([1, 2]);
    expect((await expectGaplessStream(b)).map((e) => e.aggregateVersion)).toEqual([1]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N producer — every write path emits the item's complete state", () => {
  it("createSrItem: one live event with exactly the written state", async () => {
    const u = randomUUID();
    let created: SrItemDto | undefined;
    const events = await emittedBy(u, async () => {
      created = await repos.sr.createSrItem(u, { refType: "konu", topicId: "paragraf", nextReviewDate: "2026-10-01" });
    });
    expect(events.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: created!.id, topicId: "paragraf", nextReviewDate: "2026-10-01" }),
    ]);
    expect(Object.keys(events[0].payload).sort()).toEqual(
      ["currentStep", "deleted", "lapseCount", "nextReviewDate", "refType", "reviewItemId", "status", "topicId", "userId", "wrongAnswerId"],
    );
  });

  it("setTopicCompleted: creates the konu item (due tomorrow) with its event; a repeat with an active item emits nothing", async () => {
    const u = randomUUID();
    const first = await emittedBy(u, () => repos.progress.setTopicCompleted(u, "sozcukte-anlam"));
    const [id] = await itemIds(u);
    expect(first.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: id, topicId: "sozcukte-anlam", nextReviewDate: utcPlusDays(1) }),
    ]);
    const again = await emittedBy(u, async () => {
      expect(await repos.progress.setTopicCompleted(u, "sozcukte-anlam")).toEqual({ isCompleted: true, srItemCreated: false });
    });
    expect(again).toEqual([]);
    expect(await streamRow(u)).toBe(1);
  });

  it("createWrongAnswer: the yanlis item linked to the new wrong answer, due tomorrow", async () => {
    const u = randomUUID();
    let waId = "";
    const events = await emittedBy(u, async () => {
      waId = (await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer())).id;
    });
    const [id] = await itemIds(u);
    expect(events.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: id, refType: "yanlis", wrongAnswerId: waId, nextReviewDate: utcPlusDays(1) }),
    ]);
  });

  it("recordReview: the state AFTER the ladder transition (hatirladim 1→3, kismen keeps the step, unuttum resets and counts a lapse)", async () => {
    const u = randomUUID();
    const item = await repos.sr.createSrItem(u, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-01" });
    const today = "2026-09-05";
    const remembered = await emittedBy(u, () => repos.sr.recordReview(u, item.id, "hatirladim", today));
    expect(remembered.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: item.id, topicId: "t", currentStep: 3, nextReviewDate: "2026-09-08" }),
    ]);
    const partial = await emittedBy(u, () => repos.sr.recordReview(u, item.id, "kismen", today));
    expect(partial.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: item.id, topicId: "t", currentStep: 3, nextReviewDate: "2026-09-07" }),
    ]);
    const forgot = await emittedBy(u, () => repos.sr.recordReview(u, item.id, "unuttum", today));
    expect(forgot.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: item.id, topicId: "t", currentStep: 1, nextReviewDate: "2026-09-06", lapseCount: 1 }),
    ]);
    await expectSnapshotEqualsReplay(u);
  });

  it("recordReview at step 30 makes the item kalici (still a live state — the snapshot keeps it)", async () => {
    const u = randomUUID();
    const id = randomUUID();
    await repos.backup.importBackup(u, { srItems: [srDto(u, { id, currentStep: 30, nextReviewDate: "2026-09-01" })] });
    const events = await emittedBy(u, () => repos.sr.recordReview(u, id, "hatirladim", "2026-09-05"));
    expect(events.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: id, topicId: "temel-kavramlar", currentStep: 30, nextReviewDate: "2026-09-05", status: "kalici" }),
    ]);
    await expectSnapshotEqualsReplay(u);
  });

  it("recordReview of a missing / inactive / foreign item fails inside the transaction: no event, no sequence", async () => {
    const u = randomUUID();
    const other = randomUUID();
    const foreign = await repos.sr.createSrItem(other, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-01" });
    await expect(repos.sr.recordReview(u, randomUUID(), "hatirladim", "2026-09-05")).rejects.toThrow(/Aktif tekrar maddesi/);
    await expect(repos.sr.recordReview(u, foreign.id, "hatirladim", "2026-09-05")).rejects.toThrow(/Aktif tekrar maddesi/);
    expect(await streamRow(u)).toBe(0);
    expect(await outboxCount(u)).toBe(0);
    expect(await streamRow(other)).toBe(1);
  });

  it("deleteWrongAnswer: a tombstone for the item its cascade removes; a missing / foreign wrong answer is NOT_FOUND with no sequence", async () => {
    const u = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer());
    const [itemId] = await itemIds(u);
    const removed = await emittedBy(u, () => repos.wrongAnswers.deleteWrongAnswer(u, waId));
    expect(removed.map((e) => e.payload)).toEqual([tomb(u, itemId)]);
    expect(await itemIds(u)).toEqual([]);

    const err = await expectError(repos.wrongAnswers.deleteWrongAnswer(u, waId));
    expect((err as { statusCode?: number }).statusCode).toBe(404);
    const other = randomUUID();
    const { id: otherWa } = await repos.wrongAnswers.createWrongAnswer(other, wrongAnswer());
    expect(((await expectError(repos.wrongAnswers.deleteWrongAnswer(u, otherWa))) as { statusCode?: number }).statusCode).toBe(404);
    expect(await streamRow(u)).toBe(2);
    expect(await streamRow(other)).toBe(1);
    expect(await itemIds(other)).toHaveLength(1);
    await expectSnapshotEqualsReplay(u);
  });

  it("deleteWrongAnswer: an item of ANOTHER learner linked to the wrong answer (legacy cross-learner link) gets its tombstone on THAT learner's stream", async () => {
    const owner = randomUUID();
    const linked = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(owner, wrongAnswer());
    const [ownItem] = await itemIds(owner);
    // a legacy out-of-band row: the other learner's item links to the owner's wrong answer (no event — out of band)
    const foreignItem = randomUUID();
    await db.sql`
      INSERT INTO sr_items (id, user_id, ref_type, wrong_answer_id, current_step, next_review_date, status, lapse_count)
      VALUES (${foreignItem}::uuid, ${linked}::uuid, 'yanlis', ${waId}::uuid, 3, '2026-09-20', 'aktif', 0)
    `;
    // the linked learner's consumer had seen it (a re-snapshot after the out-of-band write)
    expect((await snapshotAll(linked)).items.map((i) => i.reviewItemId)).toEqual([foreignItem]);

    const ownEvents = await emittedBy(owner, () => repos.wrongAnswers.deleteWrongAnswer(owner, waId));
    expect(ownEvents.map((e) => e.payload)).toEqual([tomb(owner, ownItem)]);
    const linkedEvents = await expectGaplessStream(linked);
    expect(linkedEvents.map((e) => e.payload)).toEqual([tomb(linked, foreignItem)]);
    expect(await itemIds(linked)).toEqual([]);
    expect((await snapshotAll(linked)).items).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N producer — importBackup (net difference, removed items, owner immutability)", () => {
  it("an IDENTICAL re-import of the learner's own export emits NOTHING and consumes no sequence", async () => {
    const u = randomUUID();
    await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer());
    await repos.sr.createSrItem(u, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-10" });
    const backup = await repos.backup.exportBackup(u);
    const events = await emittedBy(u, () => repos.backup.importBackup(u, backup as unknown as ProgressImportRequest));
    expect(events).toEqual([]);
    expect(await streamRow(u)).toBe(2);
  });

  it("add / change / remove: tombstones first (ascending id), then live states by (nextReviewDate, id); unchanged items emit nothing", async () => {
    const u = randomUUID();
    const [x, y, z, w] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await repos.backup.importBackup(u, {
      srItems: [
        srDto(u, { id: x, nextReviewDate: "2026-09-10" }),
        srDto(u, { id: y, nextReviewDate: "2026-09-11" }),
        srDto(u, { id: z, nextReviewDate: "2026-09-12" }),
      ],
    });
    const initial = await expectGaplessStream(u);
    expect(initial).toHaveLength(3);

    const events = await emittedBy(u, () =>
      repos.backup.importBackup(u, {
        srItems: [
          srDto(u, { id: x, currentStep: 7, nextReviewDate: "2026-09-30", lapseCount: 2 }), // changed
          srDto(u, { id: y, nextReviewDate: "2026-09-11" }), // identical
          srDto(u, { id: w, refType: "yanlis", topicId: null, nextReviewDate: "2026-09-05" }), // added
        ],
      }),
    );
    expect(events.map((e) => e.payload)).toEqual([
      tomb(u, z),
      live({ userId: u, reviewItemId: w, refType: "yanlis", nextReviewDate: "2026-09-05" }),
      live({ userId: u, reviewItemId: x, topicId: "temel-kavramlar", currentStep: 7, nextReviewDate: "2026-09-30", lapseCount: 2 }),
    ]);
    expect(events.map((e) => e.aggregateVersion)).toEqual([4, 5, 6]);
    // ONE root operation: every event of the import shares one correlation id
    expect(new Set(events.map((e) => e.correlationId)).size).toBe(1);
    await expectSnapshotEqualsReplay(u);
  });

  it("an import with no SR items removes every item as a tombstone", async () => {
    const u = randomUUID();
    const a = await repos.sr.createSrItem(u, { refType: "konu", topicId: "t1", nextReviewDate: "2026-09-10" });
    const b = await repos.sr.createSrItem(u, { refType: "konu", topicId: "t2", nextReviewDate: "2026-09-11" });
    const events = await emittedBy(u, () => repos.backup.importBackup(u, {}));
    expect(events.map((e) => e.payload)).toEqual([a.id, b.id].sort().map((id) => tomb(u, id)));
    await expectSnapshotEqualsReplay(u);
  });

  it("items of ANOTHER learner linked to the importing learner's wrong answers are tombstoned on their owner's stream", async () => {
    const importer = randomUUID();
    const linked = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(importer, wrongAnswer());
    const foreignItem = randomUUID();
    await db.sql`
      INSERT INTO sr_items (id, user_id, ref_type, wrong_answer_id, current_step, next_review_date, status, lapse_count)
      VALUES (${foreignItem}::uuid, ${linked}::uuid, 'yanlis', ${waId}::uuid, 1, '2026-09-20', 'aktif', 0)
    `;
    await repos.backup.importBackup(importer, {});
    expect((await expectGaplessStream(linked)).map((e) => e.payload)).toEqual([tomb(linked, foreignItem)]);
    expect(await itemIds(linked)).toEqual([]);
    expect(await itemIds(importer)).toEqual([]);
  });

  it("OWNER IMMUTABILITY — an SR item id owned by ANOTHER learner rejects the WHOLE import (409, typed code); nothing changes, no sequence", async () => {
    const owner = randomUUID();
    const importer = randomUUID();
    const theirs = await repos.sr.createSrItem(owner, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-10" });
    const mine = await repos.sr.createSrItem(importer, { refType: "konu", topicId: "m", nextReviewDate: "2026-09-10" });
    const err = (await expectError(
      repos.backup.importBackup(importer, { srItems: [srDto(importer, { id: theirs.id, nextReviewDate: "2026-12-01" })] }),
    )) as { statusCode?: number; code?: string; details?: Array<{ code?: string }> };
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe("CONFLICT");
    expect(err.details?.[0]?.code).toBe(REVIEW_ITEM_OWNERSHIP_CONFLICT_CODE);
    expect(await itemIds(importer)).toEqual([mine.id]);
    const [row] = await db.sql`SELECT user_id, next_review_date::text AS d FROM sr_items WHERE id = ${theirs.id}::uuid`;
    expect([String(row.user_id), String(row.d)]).toEqual([owner, "2026-09-10"]);
    expect(await streamRow(importer)).toBe(1);
    expect(await streamRow(owner)).toBe(1);
  });

  it("OWNER IMMUTABILITY (§6 D1) — a WRONG-ANSWER id owned by ANOTHER learner rejects the WHOLE import (409, typed code); the owner keeps it, no sequence anywhere", async () => {
    const owner = randomUUID();
    const importer = randomUUID();
    const { id: theirWa } = await repos.wrongAnswers.createWrongAnswer(owner, wrongAnswer());
    const [theirItem] = await itemIds(owner);
    const mine = await repos.sr.createSrItem(importer, { refType: "konu", topicId: "m", nextReviewDate: "2026-09-10" });
    const err = (await expectError(
      repos.backup.importBackup(importer, {
        wrongAnswers: [{ ...wrongAnswer({ mistakeReason: "taken over" }), id: theirWa, userId: importer, status: "acik", consecutiveCorrect: 0 }],
      } as unknown as ProgressImportRequest),
    )) as { statusCode?: number; code?: string; details?: Array<{ code?: string }> };
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe("CONFLICT");
    expect(err.details?.[0]?.code).toBe(WRONG_ANSWER_OWNERSHIP_CONFLICT_CODE);
    const [row] = await db.sql`SELECT user_id, mistake_reason FROM wrong_answers WHERE id = ${theirWa}::uuid`;
    expect([String(row.user_id), String(row.mistake_reason)]).toEqual([owner, "işlem hatası"]);
    expect(await itemIds(owner)).toEqual([theirItem]);
    expect(await itemIds(importer)).toEqual([mine.id]);
    expect(await streamRow(owner)).toBe(1);
    expect(await streamRow(importer)).toBe(1);
  });

  it("OWNER IMMUTABILITY (§6 D1) — an imported SR item LINKED to another learner's wrong answer rejects the WHOLE import (409); no cross-learner link is created", async () => {
    const owner = randomUUID();
    const importer = randomUUID();
    const { id: theirWa } = await repos.wrongAnswers.createWrongAnswer(owner, wrongAnswer());
    const err = (await expectError(
      repos.backup.importBackup(importer, {
        srItems: [srDto(importer, { refType: "yanlis", topicId: null, wrongAnswerId: theirWa })],
      }),
    )) as { statusCode?: number; details?: Array<{ code?: string }> };
    expect(err.statusCode).toBe(409);
    expect(err.details?.[0]?.code).toBe(WRONG_ANSWER_OWNERSHIP_CONFLICT_CODE);
    const [links] = await db.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM sr_items WHERE wrong_answer_id = ${theirWa}::uuid AND user_id <> ${owner}::uuid
    `;
    expect(Number(links.n)).toBe(0);
    expect(await streamRow(importer)).toBe(0);
    expect(await streamRow(owner)).toBe(1);
  });

  it("a backup carried to ANOTHER learner can no longer wipe the original learner's review queue (export -> import as-is is refused; with fresh ids the original is untouched)", async () => {
    const a = randomUUID();
    const c = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(a, wrongAnswer());
    const [aItem] = await itemIds(a);
    const backup = await repos.backup.exportBackup(a);
    const aStreamBefore = await streamRow(a);

    // as-is (A's SR items re-id'd, wrong answers carried unchanged — the old db-test shape): refused
    const err = (await expectError(
      repos.backup.importBackup(c, {
        wrongAnswers: backup.wrongAnswers,
        srItems: backup.srItems.map((si) => ({ ...si, id: randomUUID(), userId: c })),
      } as unknown as ProgressImportRequest),
    )) as { statusCode?: number; details?: Array<{ code?: string }> };
    expect(err.statusCode).toBe(409);
    expect(err.details?.[0]?.code).toBe(WRONG_ANSWER_OWNERSHIP_CONFLICT_CODE);

    // with fresh wrong-answer ids and remapped links: accepted, A keeps everything
    const freshWa = randomUUID();
    await repos.backup.importBackup(c, {
      wrongAnswers: backup.wrongAnswers.map((wa) => ({ ...wa, id: freshWa, userId: c })),
      srItems: backup.srItems.map((si) => ({ ...si, id: randomUUID(), userId: c, wrongAnswerId: freshWa })),
    } as unknown as ProgressImportRequest);
    const [waRow] = await db.sql`SELECT user_id FROM wrong_answers WHERE id = ${waId}::uuid`;
    expect(String(waRow.user_id)).toBe(a);

    // C deletes its wrong answer and re-imports nothing: A's queue and A's stream are untouched
    await repos.wrongAnswers.deleteWrongAnswer(c, freshWa);
    await repos.backup.importBackup(c, {});
    expect(await itemIds(a)).toEqual([aItem]);
    expect(await streamRow(a)).toBe(aStreamBefore);
    await expectSnapshotEqualsReplay(a);
    await expectSnapshotEqualsReplay(c);
  });

  it("a duplicate id inside one payload resolves in array order (the later state wins) and emits ONE event", async () => {
    const u = randomUUID();
    const id = randomUUID();
    const events = await emittedBy(u, () =>
      repos.backup.importBackup(u, {
        srItems: [srDto(u, { id, nextReviewDate: "2026-09-10" }), srDto(u, { id, nextReviewDate: "2026-09-20", currentStep: 3 })],
      }),
    );
    expect(events.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: id, topicId: "temel-kavramlar", currentStep: 3, nextReviewDate: "2026-09-20" }),
    ]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N producer — legacy rows degrade, never block (the owner's rows are never modified)", () => {
  async function insertLegacy(userId: string, cols: { ref: string; status: string; lapse: number; topic: string | null; dateSql: string; step?: number }): Promise<string> {
    const id = randomUUID();
    // the date is a SQL literal (BC / five-digit years / infinity cannot travel as a driver parameter)
    await db.sql.unsafe(
      `INSERT INTO sr_items (id, user_id, ref_type, topic_id, current_step, next_review_date, status, lapse_count)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, ${cols.dateSql}, $6, $7)`,
      [id, userId, cols.ref, cols.topic, cols.step ?? 1, cols.status, cols.lapse],
    );
    return id;
  }

  async function emitFor(userId: string, upsertedIds: string[]): Promise<ReviewItemChangedEvent[]> {
    return db.sql.begin(async (tx) => {
      await lockReviewItemStream(tx, userId);
      return emitReviewItemChanges(tx, {
        userId,
        upsertedIds,
        context: createRootStudySessionEventContext(),
        occurredAt: new Date().toISOString(),
      });
    }) as Promise<ReviewItemChangedEvent[]>;
  }

  it("empty ref_type / status become the placeholder, a negative lapse_count becomes 0, an empty topic_id passes through", async () => {
    const u = randomUUID();
    const id = await insertLegacy(u, { ref: "", status: "", lapse: -5, topic: "", dateSql: "'2026-09-10'" });
    const expected = live({ userId: u, reviewItemId: id, refType: "bilinmiyor", status: "bilinmiyor", topicId: "", lapseCount: 0 });
    const events = await emitFor(u, [id]);
    expect(events.map((e) => e.payload)).toEqual([expected]);
    expect(validateReviewItemChangedEvent(events[0])).toBe(true);
    expect((await snapshotAll(u)).items).toEqual([expected]);
    const [row] = await db.sql`SELECT ref_type, status, lapse_count FROM sr_items WHERE id = ${id}::uuid`;
    expect([row.ref_type, row.status, Number(row.lapse_count)]).toEqual(["", "", -5]);
  });

  it("a next_review_date without a YYYY-MM-DD form (five-digit year, BC, infinity) is unrepresentable: TOMBSTONE on the stream, absent from the snapshot", async () => {
    const u = randomUUID();
    const ok = await insertLegacy(u, { ref: "konu", status: "aktif", lapse: 0, topic: "t", dateSql: "'2026-09-10'" });
    const future = await insertLegacy(u, { ref: "konu", status: "aktif", lapse: 0, topic: "t", dateSql: "'10000-01-01'::date" });
    const bc = await insertLegacy(u, { ref: "konu", status: "aktif", lapse: 0, topic: "t", dateSql: "'0044-03-15 BC'::date" });
    const inf = await insertLegacy(u, { ref: "konu", status: "aktif", lapse: 0, topic: "t", dateSql: "'infinity'::date" });
    const events = await emitFor(u, [ok, future, bc, inf]);
    expect(events.map((e) => e.payload)).toEqual([
      ...[future, bc, inf].sort().map((id) => tomb(u, id)),
      live({ userId: u, reviewItemId: ok, topicId: "t" }),
    ]);
    await expectSnapshotEqualsReplay(u);
    // a write path on such an item still works: a review moves it back onto the wire with a real date
    const after = await emittedBy(u, () => repos.sr.recordReview(u, inf, "kismen", "2026-09-05"));
    expect(after.map((e) => e.payload)).toEqual([live({ userId: u, reviewItemId: inf, topicId: "t", nextReviewDate: "2026-09-07" })]);
    await expectSnapshotEqualsReplay(u);
  });

  it("a write path over a legacy row with an empty ref_type succeeds and carries the placeholder", async () => {
    const u = randomUUID();
    const id = await insertLegacy(u, { ref: "", status: "aktif", lapse: 0, topic: null, dateSql: "'2026-09-01'" });
    const events = await emittedBy(u, () => repos.sr.recordReview(u, id, "hatirladim", "2026-09-05"));
    expect(events.map((e) => e.payload)).toEqual([
      live({ userId: u, reviewItemId: id, refType: "bilinmiyor", currentStep: 3, nextReviewDate: "2026-09-08" }),
    ]);
  });

  it("removing an unrepresentable item still emits its tombstone (deletion is a change)", async () => {
    const u = randomUUID();
    const id = await insertLegacy(u, { ref: "konu", status: "aktif", lapse: 0, topic: "t", dateSql: "'infinity'::date" });
    const events = await emittedBy(u, () => repos.backup.importBackup(u, {}));
    expect(events.map((e) => e.payload)).toEqual([tomb(u, id)]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N producer — atomicity (the event, the sequence and the write commit or roll back together)", () => {
  /**
   * A failure AFTER the event was emitted — at COMMIT, from DEFERRED constraint triggers on `sr_items` (marker
   * `topic_id`) and `wrong_answers` (marker `mistake_reason`) — must take the already-inserted outbox row down with the
   * write. It could only survive if the event had been written outside the write transaction.
   */
  const MARK = "w4n-fail-at-commit";

  async function withCommitTimeFailure(run: () => Promise<void>): Promise<void> {
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4n_test_fail_sr() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (TG_OP = 'DELETE' AND OLD.topic_id = '${MARK}') OR (TG_OP <> 'DELETE' AND NEW.topic_id = '${MARK}') THEN
          RAISE EXCEPTION 'w4n-fail-at-commit: injected commit-time failure';
        END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4n_test_fail_wa() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (TG_OP = 'DELETE' AND OLD.mistake_reason = '${MARK}') OR (TG_OP <> 'DELETE' AND NEW.mistake_reason = '${MARK}') THEN
          RAISE EXCEPTION 'w4n-fail-at-commit: injected commit-time failure';
        END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4n_test_fail_sr ON sr_items`);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4n_test_fail_wa ON wrong_answers`);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w4n_test_fail_sr AFTER INSERT OR UPDATE OR DELETE ON sr_items
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w4n_test_fail_sr()
    `);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w4n_test_fail_wa AFTER INSERT OR UPDATE OR DELETE ON wrong_answers
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w4n_test_fail_wa()
    `);
    try {
      await run();
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4n_test_fail_sr ON sr_items`);
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4n_test_fail_wa ON wrong_answers`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4n_test_fail_sr()`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4n_test_fail_wa()`);
    }
  }

  it("createSrItem: no outbox row, no item, no consumed sequence; the same write without the failure commits both", async () => {
    const u = randomUUID();
    await withCommitTimeFailure(async () => {
      await expect(repos.sr.createSrItem(u, { refType: "konu", topicId: MARK, nextReviewDate: "2026-09-10" })).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(u)).toBe(0);
    expect(await streamRow(u)).toBe(0);
    expect(await itemIds(u)).toEqual([]);
    const ok = await emittedBy(u, () => repos.sr.createSrItem(u, { refType: "konu", topicId: "ok", nextReviewDate: "2026-09-10" }));
    expect(ok.map((e) => e.aggregateVersion)).toEqual([1]);
  });

  it("setTopicCompleted: the topic flag, the item and the event all roll back", async () => {
    const u = randomUUID();
    await withCommitTimeFailure(async () => {
      await expect(repos.progress.setTopicCompleted(u, MARK)).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(u)).toBe(0);
    expect(await streamRow(u)).toBe(0);
    expect(await itemIds(u)).toEqual([]);
    expect(await repos.progress.getTopicProgress(u, MARK)).toBeNull();
  });

  it("createWrongAnswer: the wrong answer, its item and the event all roll back", async () => {
    const u = randomUUID();
    await withCommitTimeFailure(async () => {
      await expect(repos.wrongAnswers.createWrongAnswer(u, wrongAnswer({ mistakeReason: MARK }))).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(u)).toBe(0);
    expect(await streamRow(u)).toBe(0);
    expect(await itemIds(u)).toEqual([]);
    expect(await repos.wrongAnswers.listWrongAnswers(u)).toEqual([]);
  });

  it("recordReview: the item keeps its state, no review row, no event", async () => {
    const u = randomUUID();
    const item = await repos.sr.createSrItem(u, { refType: "konu", topicId: MARK, nextReviewDate: "2026-09-01" });
    await withCommitTimeFailure(async () => {
      await expect(repos.sr.recordReview(u, item.id, "hatirladim", "2026-09-05")).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(u)).toBe(1);
    expect(await streamRow(u)).toBe(1);
    const [row] = await db.sql`SELECT current_step, next_review_date::text AS d FROM sr_items WHERE id = ${item.id}::uuid`;
    expect([Number(row.current_step), String(row.d)]).toEqual([1, "2026-09-01"]);
    expect(await db.sql`SELECT 1 FROM sr_reviews WHERE sr_item_id = ${item.id}::uuid`).toHaveLength(0);
  });

  it("deleteWrongAnswer: the wrong answer and its item stay, no tombstone", async () => {
    const u = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(u, wrongAnswer({ mistakeReason: MARK }));
    await withCommitTimeFailure(async () => {
      await expect(repos.wrongAnswers.deleteWrongAnswer(u, waId)).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(u)).toBe(1);
    expect(await streamRow(u)).toBe(1);
    expect(await itemIds(u)).toHaveLength(1);
    expect(await repos.wrongAnswers.getWrongAnswer(u, waId)).not.toBeNull();
  });

  it("importBackup: no event at all (neither tombstones nor live states), the old items stay", async () => {
    const u = randomUUID();
    const kept = await repos.sr.createSrItem(u, { refType: "konu", topicId: "kept", nextReviewDate: "2026-09-10" });
    await withCommitTimeFailure(async () => {
      await expect(
        repos.backup.importBackup(u, { srItems: [srDto(u, { topicId: "fine" }), srDto(u, { topicId: MARK })] }),
      ).rejects.toThrow(/w4n-fail-at-commit/);
    });
    expect(await outboxCount(u)).toBe(1);
    expect(await streamRow(u)).toBe(1);
    expect(await itemIds(u)).toEqual([kept.id]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N producer — request lineage from the end-user routes", () => {
  const USER = "44444444-dddd-4000-8000-0000000d0004";
  const TOKEN = "w4n-jwt-user";
  let app: ProgressAppInstance;
  let base: string;

  beforeAll(async () => {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN, { sub: USER, email: "w4n@kpss.test", role: "authenticated" });
    app = createProgressApp({
      config: { port: 0, environment: "test", serviceName: "kpss-progress-w4n-lineage" },
      verifier,
      repositories: createPostgresProgressRepositories(db.sql),
    });
    const { port } = await app.server.listen(0);
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  it("topic complete, wrong-answer create, review submit and wrong-answer delete stamp the caller's correlation / causation ids", async () => {
    const corr = "w4n-http-corr-1";
    const cause = randomUUID();
    const headers = {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      [HEADER_CORRELATION_ID]: corr,
      [HEADER_CAUSATION_ID]: cause,
    };
    expect((await fetch(`${base}/v1/progress/topics/paragraf/complete`, { method: "POST", headers })).status).toBe(200);
    const created = await fetch(`${base}/v1/wrong-answers`, { method: "POST", headers, body: JSON.stringify(wrongAnswer()) });
    expect(created.status).toBe(200);
    const { id: waId } = (await created.json()) as { id: string };
    const [konu] = await db.sql`SELECT id FROM sr_items WHERE user_id = ${USER}::uuid AND ref_type = 'konu'`;
    const submitted = await fetch(`${base}/v1/reviews/submit`, {
      method: "POST",
      headers,
      body: JSON.stringify({ srItemId: String(konu.id), result: "hatirladim" }),
    });
    expect(submitted.status).toBe(200);
    expect((await fetch(`${base}/v1/wrong-answers/${waId}`, { method: "DELETE", headers })).status).toBe(200);

    const events = await expectGaplessStream(USER);
    expect(events).toHaveLength(4);
    for (const e of events) {
      expect(e.correlationId).toBe(corr);
      expect(e.traceId).toBe(corr);
      expect(e.causationId).toBe(cause);
    }
    expect(events.map((e) => e.payload.deleted)).toEqual([false, false, false, true]);
  });

  it("a write without inbound lineage is its own root operation (fresh correlation id, null causation)", async () => {
    const u = randomUUID();
    const [e] = await emittedBy(u, () => repos.sr.createSrItem(u, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-10" }));
    expect(e.correlationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(e.correlationId).not.toBe(u);
    expect(e.causationId).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-N producer — source-write-path regression guard + out-of-band inventory", () => {
  const SRC = fileURLToPath(new URL("../", import.meta.url));
  const REPO_ROOT = path.resolve(SRC, "../../..");
  const SR_WRITE_RE = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:ONLY\s+)?(?:public\.)?sr_items\b/gi;
  /** A wrong-answer DELETE removes linked items through ON DELETE CASCADE — it is a review-item write too. */
  const WA_DELETE_RE = /\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:ONLY\s+)?(?:public\.)?wrong_answers\b/gi;
  /** The public write paths: each runs in its own transaction and locks the learner's review-item stream FIRST. */
  const ENTRY_POINTS = ["createSrItem", "setTopicCompleted", "createWrongAnswer", "recordReview", "deleteWrongAnswer", "importBackup"];

  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name === "__tests__" || name === "node_modules" || name === "dist" || name === "target") continue;
        walk(full, out);
      } else if (name.endsWith(".ts") && !name.endsWith(".test.ts")) out.push(full);
    }
    return out;
  }

  function methods(source: string): Array<{ name: string; start: number; end: number }> {
    const re = /^ {2}(?:public |private )?(?:async )?([A-Za-z0-9_]+)\s*(?:<[^>]*>)?\(/gm;
    const found: Array<{ name: string; start: number }> = [];
    for (let m = re.exec(source); m; m = re.exec(source)) found.push({ name: m[1], start: m.index });
    return found.map((f, i) => ({ ...f, end: i + 1 < found.length ? found[i + 1].start : source.length }));
  }

  function writersOf(re: RegExp): Map<string, Set<string>> {
    const writers = new Map<string, Set<string>>();
    for (const file of walk(SRC)) {
      const source = readFileSync(file, "utf8");
      const ms = methods(source);
      for (const m of source.matchAll(re)) {
        const idx = m.index ?? 0;
        const owner = ms.find((x) => x.start <= idx && idx < x.end)?.name ?? "<module>";
        const rel = path.relative(SRC, file).split(path.sep).join("/");
        if (!writers.has(rel)) writers.set(rel, new Set());
        writers.get(rel)!.add(owner);
      }
    }
    return writers;
  }

  it("the ONLY runtime writers of sr_items (and deleters of wrong_answers) are the known methods of the Postgres repository", () => {
    const sr = writersOf(SR_WRITE_RE);
    expect([...sr.keys()]).toEqual(["adapters/postgres-progress-repository.ts"]);
    expect([...sr.get("adapters/postgres-progress-repository.ts")!].sort()).toEqual(
      ["createSrItemInTransaction", "deleteWrongAnswer", "importBackup", "recordReview"].sort(),
    );
    const wa = writersOf(WA_DELETE_RE);
    expect([...wa.keys()]).toEqual(["adapters/postgres-progress-repository.ts"]);
    expect([...wa.get("adapters/postgres-progress-repository.ts")!].sort()).toEqual(["deleteWrongAnswer", "importBackup"]);
  });

  it("every write path locks the review-item stream FIRST, in its own transaction, and emits in the same body", () => {
    const source = readFileSync(path.join(SRC, "adapters/postgres-progress-repository.ts"), "utf8");
    const ms = methods(source);
    const firstWriteRe = new RegExp(`(?:${SR_WRITE_RE.source})|(?:${WA_DELETE_RE.source})|INSERT\\s+INTO\\s+wrong_answers|createSrItemInTransaction\\(`, "i");
    for (const name of ENTRY_POINTS) {
      const m = ms.find((x) => x.name === name)!;
      const body = source.slice(m.start, m.end);
      const lockAt = body.search(/lockReviewItemStreams?\(/);
      const firstWrite = body.search(firstWriteRe);
      expect(lockAt, `${name}: no review-item stream lock`).toBeGreaterThanOrEqual(0);
      expect(firstWrite, `${name}: no review-item write found (guard would be vacuous)`).toBeGreaterThan(0);
      expect(lockAt, `${name}: the stream must be locked BEFORE the first review-item write`).toBeLessThan(firstWrite);
      expect(body, `${name}: runs in one DB transaction`).toContain("this.sql.begin(");
      expect(/emitReviewItemChanges\(|createSrItemInTransaction\(/.test(body), `${name}: emits in the same body`).toBe(true);
      expect(body, `${name}: no raw publish`).not.toMatch(/\.publish\(/);
    }
    // the private insert helper emits, and is called only by the three create paths (inside their transactions)
    const helper = ms.find((x) => x.name === "createSrItemInTransaction")!;
    expect(source.slice(helper.start, helper.end)).toContain("emitReviewItemChanges(");
    const callers = ms.filter((x) => x.name !== "createSrItemInTransaction" && source.slice(x.start, x.end).includes("createSrItemInTransaction(")).map((x) => x.name);
    expect(callers.sort()).toEqual(["createSrItem", "createWrongAnswer", "setTopicCompleted"]);
    // the removal paths take their tombstone sets from the removing statement
    for (const name of ["deleteWrongAnswer", "importBackup"]) {
      const m = ms.find((x) => x.name === name)!;
      expect(source.slice(m.start, m.end), name).toMatch(/DELETE FROM sr_items[\s\S]*?RETURNING id, user_id/);
      expect(source.slice(m.start, m.end), name).toContain("emitForeignReviewItemTombstones(");
    }
  });

  /** §6 D2 — where a body's first ROW lock / row write sits relative to its multi-stream lock. */
  function multiStreamLockOrder(body: string): { lockAt: number; firstRowLock: number; checkAt: number; retried: boolean } {
    const firstRowLock = body.search(
      new RegExp(`FOR UPDATE|(?:${SR_WRITE_RE.source})|(?:${WA_DELETE_RE.source})|INSERT\\s+INTO\\s+wrong_answers`, "i"),
    );
    return {
      lockAt: body.indexOf("lockReviewItemStreams("),
      firstRowLock,
      checkAt: body.indexOf("assertReviewItemOwnersLocked("),
      retried: body.includes("withReviewItemOwnerRetry("),
    };
  }

  it("§6 D2 — a path that can tombstone ANOTHER learner's items locks every involved stream (ascending) BEFORE any row lock, re-checks the owners under the row lock and retries", () => {
    const source = readFileSync(path.join(SRC, "adapters/postgres-progress-repository.ts"), "utf8");
    const ms = methods(source);
    const foreignEmitters = ms.filter((x) => source.slice(x.start, x.end).includes("emitForeignReviewItemTombstones(")).map((x) => x.name);
    expect(foreignEmitters.sort()).toEqual(["deleteWrongAnswer", "importBackup"]);
    for (const name of foreignEmitters) {
      const m = ms.find((x) => x.name === name)!;
      const body = source.slice(m.start, m.end);
      const order = multiStreamLockOrder(body);
      expect(order.lockAt, `${name}: locks the involved streams with lockReviewItemStreams`).toBeGreaterThanOrEqual(0);
      expect(order.firstRowLock, `${name}: a row lock exists (guard not vacuous)`).toBeGreaterThan(0);
      expect(order.lockAt, `${name}: streams locked BEFORE the first row lock`).toBeLessThan(order.firstRowLock);
      expect(order.checkAt, `${name}: owners re-checked under the row lock`).toBeGreaterThan(order.firstRowLock);
      // the first removal that can reach ANOTHER learner's rows (by wrong-answer link, or the cascading wrong-answer
      // delete) — the import's earlier removal of the caller's OWN items is covered by the caller's own stream lock
      const firstForeignRemoval = body.search(/DELETE FROM sr_items\s+WHERE wrong_answer_id|DELETE FROM wrong_answers/i);
      expect(firstForeignRemoval, `${name}: a foreign-reaching removal exists (guard not vacuous)`).toBeGreaterThan(0);
      expect(order.checkAt, `${name}: owners re-checked BEFORE the first foreign-reaching removal`).toBeLessThan(firstForeignRemoval);
      expect(order.retried, `${name}: an owner-set change retries the whole transaction`).toBe(true);
      // the single-stream lock is not used here (it would lock only the caller, the pre-fix shape)
      expect(body.includes("lockReviewItemStream("), `${name}: no single-stream lock`).toBe(false);
    }
  });

  it("§6 D2 — the guard BITES: the pre-fix shape (caller lock, row lock, delete, foreign lock in the emitter) is detected", () => {
    const preFix = [
      "await this.sql.begin(async (tx) => {",
      "  await lockReviewItemStream(tx, userId);",
      "  await tx`SELECT id FROM wrong_answers WHERE id = ${id}::uuid FOR UPDATE`;",
      "  const removed = await tx`DELETE FROM sr_items WHERE wrong_answer_id = ${id}::uuid RETURNING id, user_id`;",
      "  await emitForeignReviewItemTombstones(tx, userId, removed, ctx, at);",
      "});",
    ].join("\n");
    const order = multiStreamLockOrder(preFix);
    expect(order.lockAt).toBe(-1);
    expect(order.checkAt).toBe(-1);
    expect(order.retried).toBe(false);
    const lateLock = "await tx`SELECT 1 FROM wrong_answers FOR UPDATE`;\nawait lockReviewItemStreams(tx, owners);";
    const late = multiStreamLockOrder(lateLock);
    expect(late.lockAt).toBeGreaterThan(late.firstRowLock);
  });

  it("§6 D2 — lock-order helpers: an unlocked owner aborts the attempt; the retry re-runs with the learned owners and gives up after the bound", async () => {
    const a = "00000000-0000-4000-8000-00000000000a";
    const b = "00000000-0000-4000-8000-00000000000b";
    expect(() => assertReviewItemOwnersLocked([a], [a.toUpperCase()])).not.toThrow();
    let caught: unknown;
    try {
      assertReviewItemOwnersLocked([a], [b, a, b]);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ReviewItemOwnerSetChangedError);
    expect((caught as ReviewItemOwnerSetChangedError).owners).toEqual([b]);

    const seen: string[][] = [];
    const result = await withReviewItemOwnerRetry(async (known) => {
      seen.push([...known]);
      if (!known.includes(b)) throw new ReviewItemOwnerSetChangedError([b]);
      return "done";
    });
    expect(result).toBe("done");
    expect(seen).toEqual([[], [b]]);

    let attempts = 0;
    await expect(
      withReviewItemOwnerRetry(async () => {
        attempts++;
        throw new ReviewItemOwnerSetChangedError([`${attempts}`]);
      }),
    ).rejects.toBeInstanceOf(ReviewItemOwnerSetChangedError);
    expect(attempts).toBe(REVIEW_ITEM_OWNER_RETRY_ATTEMPTS);

    let other = 0;
    await expect(
      withReviewItemOwnerRetry(async () => {
        other++;
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(other).toBe(1);
  });

  it("the guard BITES: a writer outside the known set, and a lock after the first write, are detected", () => {
    const synthetic = "  async sneaky(u) {\n    await this.sql`UPDATE sr_items SET status = 'x'`;\n  }\n";
    const ms = methods(synthetic);
    const owners = [...synthetic.matchAll(SR_WRITE_RE)].map((m) => ms.find((x) => x.start <= (m.index ?? 0) && (m.index ?? 0) < x.end)?.name);
    expect(owners).toEqual(["sneaky"]);
    const late = "await tx`DELETE FROM sr_items WHERE x`;\nawait lockReviewItemStream(tx, u);";
    expect(late.indexOf("lockReviewItemStream(")).toBeGreaterThan(late.search(new RegExp(SR_WRITE_RE.source, "i")));
  });

  it("OUT-OF-BAND writers of sr_items are inventoried and classified RESNAPSHOT_REQUIRED (no fabricated events)", () => {
    const scriptsDir = path.join(REPO_ROOT, "scripts");
    const writers: string[] = [];
    for (const name of readdirSync(scriptsDir)) {
      if (!name.endsWith(".ts") && !name.endsWith(".mjs")) continue;
      const source = readFileSync(path.join(scriptsDir, name), "utf8");
      if (/sr_items/.test(source) && /\b(UPDATE|INSERT\s+INTO|DELETE\s+FROM)\b/.test(source)) writers.push(name);
    }
    const CLASSIFIED: Record<string, string> = {
      // one-time curriculum-identity rewrite of sr_items.topic_id (a declared state field)
      "backfill-curriculum-identity.ts": "RESNAPSHOT_REQUIRED",
    };
    expect(writers.sort()).toEqual(Object.keys(CLASSIFIED).sort());
    const backfill = readFileSync(path.join(scriptsDir, "backfill-curriculum-identity.ts"), "utf8");
    expect(backfill).not.toMatch(/review_item_stream|review\.item\.changed/);
  });

  it(
    "no OTHER service writes the Progress-owned sr_items",
    () => {
      const servicesDir = path.join(REPO_ROOT, "services");
      for (const name of readdirSync(servicesDir)) {
        if (name === "progress-api" || name === "spring-platform") continue;
        const dir = path.join(servicesDir, name, "src");
        try {
          statSync(dir);
        } catch {
          continue;
        }
        for (const file of walk(dir)) {
          expect(readFileSync(file, "utf8").match(SR_WRITE_RE) ?? [], file).toEqual([]);
        }
      }
    },
    REPO_SCAN_TIMEOUT_MS,
  );
});

// ---------------------------------------------------------------------------------------------------------
describe.skipIf(!LIVE)("W4-N producer — live PostgreSQL concurrency (one learner's writers serialize on the stream row)", () => {
  it("concurrent creates / reviews / wrong-answer deletes for ONE learner commit a contiguous sequence; snapshot == replay", async () => {
    const u = randomUUID();
    const seed = await Promise.all(
      Array.from({ length: 6 }, (_, i) => repos.sr.createSrItem(u, { refType: "konu", topicId: `t${i}`, nextReviewDate: "2026-09-01" })),
    );
    const was = await Promise.all(Array.from({ length: 3 }, () => repos.wrongAnswers.createWrongAnswer(u, wrongAnswer())));
    await Promise.all([
      ...seed.map((s, i) => repos.sr.recordReview(u, s.id, i % 2 === 0 ? "hatirladim" : "unuttum", "2026-09-05")),
      ...was.map((w) => repos.wrongAnswers.deleteWrongAnswer(u, w.id)),
      ...Array.from({ length: 4 }, (_, i) => repos.sr.createSrItem(u, { refType: "konu", topicId: `n${i}`, nextReviewDate: "2026-09-02" })),
      repos.progress.setTopicCompleted(u, "paragraf"),
    ]);
    const events = await expectGaplessStream(u);
    expect(events).toHaveLength(6 + 3 + 6 + 3 + 4 + 1);
    await expectSnapshotEqualsReplay(u);
    expect(await readReviewItemStreamSequence(db.sql, u)).toBe(events.length);
  });

  /** Wait until some backend is blocked on a lock (the concurrent write reached its waiting point). */
  async function waitForLockWaiter(): Promise<void> {
    for (let i = 0; i < 200; i++) {
      const [row] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted`;
      if (Number(row.n) > 0) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("no backend ever waited on a lock");
  }

  /** A legacy / out-of-band cross-learner link: `linked`'s item points at `owner`'s wrong answer. */
  async function insertCrossLink(linked: string, waId: string): Promise<string> {
    const id = randomUUID();
    await db.sql`
      INSERT INTO sr_items (id, user_id, ref_type, wrong_answer_id, current_step, next_review_date, status, lapse_count)
      VALUES (${id}::uuid, ${linked}::uuid, 'yanlis', ${waId}::uuid, 1, '2026-09-20', 'aktif', 0)
    `;
    return id;
  }

  it("§6 D2 — deleteWrongAnswer vs the linked learner's review (stream, then item row) cannot deadlock: the foreign stream is locked before the item row", async () => {
    const owner = randomUUID();
    const linked = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(owner, wrongAnswer());
    const foreignItem = await insertCrossLink(linked, waId);

    let releaseReviewer: () => void = () => undefined;
    const reviewerMayFinish = new Promise<void>((r) => (releaseReviewer = r));
    let reviewerHasStream: () => void = () => undefined;
    const streamHeld = new Promise<void>((r) => (reviewerHasStream = r));
    let itemLockedByReviewer = false;
    // the linked learner's own review, in recordReview's lock order: its stream row FIRST, then the item row
    const reviewer = db.sql.begin(async (tx) => {
      await lockReviewItemStream(tx, linked);
      reviewerHasStream();
      await reviewerMayFinish;
      await tx`SET LOCAL lock_timeout = '5s'`;
      const rows = await tx`SELECT id FROM sr_items WHERE id = ${foreignItem}::uuid FOR UPDATE`;
      itemLockedByReviewer = rows.length === 1;
    });
    await streamHeld;
    const deletion = repos.wrongAnswers.deleteWrongAnswer(owner, waId);
    await waitForLockWaiter(); // the deletion now waits — on the linked learner's STREAM, holding no sr_items row
    releaseReviewer();
    await reviewer; // pre-fix: the deletion held the item row and waited for this stream -> 40P01 on one side
    await deletion;
    expect(itemLockedByReviewer).toBe(true);
    expect((await expectGaplessStream(linked)).map((e) => e.payload)).toEqual([tomb(linked, foreignItem)]);
    expect(await itemIds(linked)).toEqual([]);
  });

  it("§6 D2 — a link that appears after the owner read is caught under the wrong-answer lock and the deletion retries with that owner's stream locked", async () => {
    const owner = randomUUID();
    const linked = randomUUID();
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(owner, wrongAnswer());
    const [ownItem] = await itemIds(owner);

    let releaseHolder: () => void = () => undefined;
    const holderMayFinish = new Promise<void>((r) => (releaseHolder = r));
    let holderHasStream: () => void = () => undefined;
    const streamHeld = new Promise<void>((r) => (holderHasStream = r));
    // hold the OWNER's stream so the deletion stops after its owner read (it sees no foreign owner yet)
    const holder = db.sql.begin(async (tx) => {
      await lockReviewItemStream(tx, owner);
      holderHasStream();
      await holderMayFinish;
    });
    await streamHeld;
    const deletion = repos.wrongAnswers.deleteWrongAnswer(owner, waId);
    await waitForLockWaiter();
    const foreignItem = await insertCrossLink(linked, waId); // out of band, between the read and the row lock
    releaseHolder();
    await holder;
    await deletion;
    expect((await expectGaplessStream(owner)).map((e) => e.payload).at(-1)).toEqual(tomb(owner, ownItem));
    expect((await expectGaplessStream(linked)).map((e) => e.payload)).toEqual([tomb(linked, foreignItem)]);
    expect(await itemIds(linked)).toEqual([]);
  });
});
