/**
 * @fileoverview W4-A — Progress Study-Session PROJECTION SOURCE CONTRACT (runtime proofs).
 * MIGRATION_ROADMAP §M14 Step 1; PLATFORM_ARCHITECTURE §C9/§C10/§C11/§R8–§R10.
 *
 *   authoritative snapshot @ learner stream sequence W
 *   + the ordered `study.session.changed` tail (aggregateVersion > W)
 *   + idempotent overlap
 *   = the current authoritative Progress study-session state
 *
 * Runs against the embedded PGlite engine under `npm test` (single connection) and against a real
 * local PostgreSQL when `TEST_PROGRESS_DATABASE_URL` is set. The `live PostgreSQL` block at the bottom
 * (REAL concurrency, REPEATABLE READ across connections) is ONLY meaningful on a live database; it is
 * skipped — never silently green — on PGlite. Synthetic identities only; no provider, no production.
 *
 * NOT here: a projection worker, a consumer checkpoint, a read store, a BFF read. The reducer used below
 * is a TEST-ONLY oracle (`test-study-session-reducer.ts`).
 */

import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  HEADER_CORRELATION_ID,
  isGetStudySessionSnapshotResponse,
  validateStudySessionChangedEvent,
  validateStudySessionCompletedV2Event,
  type CreateStudySessionRequest,
  type StudySessionChangedEvent,
  type StudySessionDto,
  type StudySessionProjectionState,
} from "@kpss/contracts";
import { RedMetricsRegistry, TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "./test-backbone-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { createInMemoryProgressRepositories } from "../adapters/in-memory-progress-repository.js";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import type { ProgressRepositories } from "../domain/types.js";
import { allocateStudySessionStreamSequences, lockStudySessionStream } from "../events/study-session-stream.js";
import { materializeStudySessionChangedV1 } from "../events/materialize-study-session-changed.js";
import { computeStudySessionNetDifference, studySessionStateFromRow } from "../events/study-session-state.js";
import { createRootStudySessionEventContext } from "../events/event-write-context.js";
import { checkProgressSourceRow, SOURCE_CONTRACTS } from "../events/progress-source-contract.js";
import { claimOutboxBatch } from "../events/progress-outbox-store.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import { PostgresEventBackbone } from "../events/postgres-event-backbone.js";
import {
  StudySessionSnapshotInvalidCursorError,
  StudySessionSnapshotStaleError,
  decodeStudySessionSnapshotCursor,
  encodeStudySessionSnapshotCursor,
} from "../domain/study-session-snapshot.js";
import { STUDY_SESSION_OWNERSHIP_CONFLICT_CODE } from "../domain/study-session-import.js";
import { LearnerStreamReducer, TestStreamRouter, shuffled } from "./test-study-session-reducer.js";

const LIVE_URL = process.env.TEST_PROGRESS_DATABASE_URL;
const LIVE = Boolean(LIVE_URL);

const SUBJECT = "matematik";
const TOPIC = "temel-kavramlar";
const TOPIC_2 = "sozcukte-anlam";

let db: TestPostgresInstance;
let backbone: TestBackboneInstance;
let repos: ProgressRepositories;
const learners: string[] = [];

/** A fresh synthetic learner, registered for cleanup. */
function learner(): string {
  const id = randomUUID();
  learners.push(id);
  return id;
}

beforeAll(async () => {
  db = await createTestProgressDatabase();
  backbone = await createTestEventBackbone();
  repos = createPostgresProgressRepositories(db.sql);
});

afterEach(async () => {
  for (const id of learners.splice(0)) {
    // changed rows are keyed by the learner (aggregate_id); completed rows by the SESSION id — both carry payload.userId
    await db.sql`DELETE FROM domain_outbox WHERE aggregate_id = ${id} OR envelope->'payload'->>'userId' = ${id}`;
    await db.sql`DELETE FROM study_sessions WHERE user_id = ${id}::uuid`;
    await db.sql`DELETE FROM study_session_stream WHERE user_id = ${id}::uuid`;
  }
  await db.sql`DROP TRIGGER IF EXISTS _w4a_block_changed_trg ON domain_outbox`;
});

afterAll(async () => {
  await db?.close();
  await backbone?.close();
});

// ---------------------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------------------

function input(over: Partial<CreateStudySessionRequest> = {}): CreateStudySessionRequest {
  return {
    subjectId: SUBJECT,
    topicId: TOPIC,
    questionCount: 20,
    correct: 15,
    wrong: 3,
    blank: 2,
    durationMin: 40,
    date: "2026-09-08",
    ...over,
  };
}

function dto(userId: string, over: Partial<StudySessionDto> = {}): StudySessionDto {
  return {
    id: randomUUID(),
    userId,
    date: "2026-09-08",
    subjectId: SUBJECT,
    topicId: TOPIC,
    taskId: null,
    questionCount: 10,
    correct: 7,
    wrong: 2,
    blank: 1,
    durationMin: 25,
    source: null,
    createdAt: "2026-09-08T08:00:00.000Z",
    ...over,
  };
}

function parseEnvelope(raw: unknown): StudySessionChangedEvent {
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as StudySessionChangedEvent;
}

async function changedEvents(userId: string, sql: postgres.Sql = db.sql): Promise<StudySessionChangedEvent[]> {
  const rows = await sql`
    SELECT envelope FROM domain_outbox
    WHERE event_type = 'study.session.changed' AND aggregate_id = ${userId}
  `;
  return rows.map((r) => parseEnvelope(r.envelope)).sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

async function streamSeq(userId: string, sql: postgres.Sql = db.sql): Promise<number> {
  const rows = await sql`SELECT last_sequence FROM study_session_stream WHERE user_id = ${userId}::uuid`;
  return rows.length === 0 ? 0 : Number(rows[0].last_sequence);
}

async function authoritative(userId: string, sql: postgres.Sql = db.sql): Promise<StudySessionProjectionState[]> {
  const rows = await sql`
    SELECT id, date::text AS date, subject_id, topic_id, question_count, correct, wrong, blank, duration_min
    FROM study_sessions WHERE user_id = ${userId}::uuid ORDER BY id
  `;
  return rows.map((r) => studySessionStateFromRow(r));
}

interface FullSnapshot {
  streamSequence: number;
  items: StudySessionProjectionState[];
  restarts: number;
  pages: number;
}

/** A COMPLETE snapshot, paged; restarts from page 1 on SNAPSHOT_STALE (never stitches pages). */
async function snapshotAll(userId: string, limit?: number, source = repos.studySessionSource!): Promise<FullSnapshot> {
  for (let attempt = 0; attempt < 200; attempt++) {
    try {
      const items: StudySessionProjectionState[] = [];
      let streamSequence: number | undefined;
      let cursor: string | undefined;
      let pages = 0;
      do {
        const page = await source.getStudySessionSnapshot({ userId, cursor, limit });
        pages++;
        if (streamSequence === undefined) streamSequence = page.streamSequence;
        else expect(page.streamSequence, "every page of one snapshot carries the SAME W").toBe(streamSequence);
        items.push(...page.items);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return { streamSequence: streamSequence ?? 0, items, restarts: attempt, pages };
    } catch (e) {
      if (e instanceof StudySessionSnapshotStaleError) continue;
      throw e;
    }
  }
  throw new Error("snapshotAll: could not obtain a stable snapshot");
}

/** snapshot @ W + ALL events (any order, with overlap) → the reducer's state. */
function reduce(userId: string, snapshot: { streamSequence: number; items: StudySessionProjectionState[] }, events: unknown[]) {
  const reducer = new LearnerStreamReducer(userId, snapshot);
  for (const e of events) reducer.offer(e);
  return reducer;
}

async function expectConverges(userId: string, early?: FullSnapshot): Promise<void> {
  const snapshot = early ?? { streamSequence: 0, items: [] as StudySessionProjectionState[] };
  const reducer = reduce(userId, snapshot, shuffled(await changedEvents(userId), 7));
  expect(reducer.needsResnapshot(), "no unfilled gap after the full tail").toBe(false);
  expect(reducer.state()).toEqual(await authoritative(userId));
  expect(reducer.lastApplied).toBe(await streamSeq(userId));
}

async function expectError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (e) {
    return e;
  }
  throw new Error("expected the promise to reject");
}

function detailCode(err: unknown): string | undefined {
  return (err as { details?: Array<{ code?: string }> }).details?.[0]?.code;
}

async function blockChangedOutboxInserts(): Promise<void> {
  await db.sql.unsafe(`
    CREATE OR REPLACE FUNCTION _w4a_block_changed() RETURNS trigger AS $$
    BEGIN
      IF NEW.event_type = 'study.session.changed' THEN RAISE EXCEPTION 'w4a injected changed-event failure'; END IF;
      RETURN NEW;
    END; $$ LANGUAGE plpgsql;
  `);
  await db.sql.unsafe(`
    CREATE TRIGGER _w4a_block_changed_trg BEFORE INSERT ON domain_outbox
    FOR EACH ROW EXECUTE FUNCTION _w4a_block_changed();
  `);
}

async function unblockChangedOutboxInserts(): Promise<void> {
  await db.sql.unsafe(`DROP TRIGGER IF EXISTS _w4a_block_changed_trg ON domain_outbox`);
}

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — the learner stream sequence (producer-owned ordering)", () => {
  it("the first committed mutation is sequence 1 and each further one is exactly +1", async () => {
    const u = learner();
    expect(await streamSeq(u)).toBe(0);
    await repos.studySessions.createStudySession(u, input());
    await repos.studySessions.createStudySession(u, input({ topicId: TOPIC_2 }));
    await repos.studySessions.createStudySession(u, input());
    expect((await changedEvents(u)).map((e) => e.aggregateVersion)).toEqual([1, 2, 3]);
    expect(await streamSeq(u)).toBe(3);
  });

  it("learners have INDEPENDENT streams (no global sequence)", async () => {
    const a = learner();
    const b = learner();
    await repos.studySessions.createStudySession(a, input());
    await repos.studySessions.createStudySession(a, input());
    await repos.studySessions.createStudySession(b, input());
    expect((await changedEvents(a)).map((e) => e.aggregateVersion)).toEqual([1, 2]);
    expect((await changedEvents(b)).map((e) => e.aggregateVersion)).toEqual([1]);
  });

  it("allocation is transactional: a rolled-back transaction consumes NOTHING", async () => {
    const u = learner();
    await expectError(
      db.sql.begin(async (tx) => {
        const seq = await allocateStudySessionStreamSequences(tx, u, 3);
        expect(seq).toEqual({ first: 1, last: 3 });
        throw new Error("force rollback");
      }),
    );
    expect(await streamSeq(u)).toBe(0);
    const seq = await db.sql.begin(async (tx) => allocateStudySessionStreamSequences(tx, u, 1));
    expect(seq).toEqual({ first: 1, last: 1 });
  });

  it("allocate(n) hands out a contiguous run; lock does not advance", async () => {
    const u = learner();
    await db.sql.begin(async (tx) => {
      expect(await lockStudySessionStream(tx, u)).toBe(0);
      expect(await allocateStudySessionStreamSequences(tx, u, 4)).toEqual({ first: 1, last: 4 });
      expect(await allocateStudySessionStreamSequences(tx, u, 2)).toEqual({ first: 5, last: 6 });
    });
    expect(await streamSeq(u)).toBe(6);
    await expectError(db.sql.begin(async (tx) => allocateStudySessionStreamSequences(tx, u, 0)));
    await expectError(db.sql.begin(async (tx) => allocateStudySessionStreamSequences(tx, u, 1.5)));
  });

  it("there is NO per-session revision, NO tombstone table and NO preparation id in the Progress schema", async () => {
    const tables = (await db.sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`).map((r) => String(r.table_name));
    expect(tables.filter((t) => /tombstone|revision/i.test(t))).toEqual([]);
    // the ONLY study-session tables are the authoritative rows and the one per-learner stream row
    expect(tables.filter((t) => /^study_session/.test(t)).sort()).toEqual(["study_session_stream", "study_sessions"]);
    const sessionColumns = (await db.sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'study_sessions'`).map((r) => String(r.column_name));
    expect(sessionColumns.filter((c) => /revision|version|preparation/i.test(c))).toEqual([]);
    const streamColumns = (await db.sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'study_session_stream' ORDER BY ordinal_position`).map((r) => String(r.column_name));
    expect(streamColumns).toEqual(["user_id", "last_sequence"]);
    const outboxColumns = (await db.sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'domain_outbox'`).map((r) => String(r.column_name));
    expect(outboxColumns.filter((c) => /preparation/i.test(c))).toEqual([]);
  });

  it("study_session_stream is Progress-owned user-keyed state: user_id PK, a >= 0 CHECK, no cross-domain FK (M40 purge inventory)", async () => {
    const fks = await db.sql`
      SELECT 1 FROM information_schema.table_constraints
      WHERE table_name = 'study_session_stream' AND constraint_type = 'FOREIGN KEY'
    `;
    expect(fks).toHaveLength(0);
    const u = learner();
    await expectError(db.sql`INSERT INTO study_session_stream (user_id, last_sequence) VALUES (${u}::uuid, -1)`);
    const migrateSource = readFileSync(new URL("../db/migrate.ts", import.meta.url), "utf8");
    expect(migrateSource).toMatch(/study_session_stream \([\s\S]*?user_id UUID PRIMARY KEY,[\s\S]*?last_sequence BIGINT NOT NULL/);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — study.session.changed v1 materialization", () => {
  const base = () => ({
    userId: randomUUID(),
    state: {
      studySessionId: randomUUID(),
      date: "2026-09-08",
      subjectId: SUBJECT,
      topicId: TOPIC,
      questionCount: 20,
      correct: 15,
      wrong: 3,
      blank: 2,
      durationMin: 40 as number | null,
    },
    deleted: false,
    streamSequence: 1,
    eventId: randomUUID(),
    occurredAt: "2026-09-08T09:00:00.000Z",
  });

  it("builds a valid ordered-stream event: aggregateId = userId, aggregateType = learner_study_sessions, aggregateVersion = the sequence", () => {
    const facts = base();
    const e = materializeStudySessionChangedV1(facts, createRootStudySessionEventContext());
    expect(validateStudySessionChangedEvent(e)).toBe(true);
    expect(e.type).toBe("study.session.changed");
    expect(e.version).toBe("1.0.0");
    expect(e.aggregateType).toBe("learner_study_sessions");
    expect(e.aggregateId).toBe(facts.userId);
    expect(e.payload.userId).toBe(facts.userId);
    expect(e.aggregateVersion).toBe(1);
    expect(e.producer).toBe("kpss-progress-api");
  });

  it("the payload is EXACTLY the 11 declared fields — a row-shaped state can never leak a task link / free-text source", () => {
    const facts = base();
    const leaky = { ...facts.state, taskId: randomUUID(), source: "free text", created_at: "x", preparationId: randomUUID(), user_id: facts.userId };
    const e = materializeStudySessionChangedV1({ ...facts, state: leaky }, createRootStudySessionEventContext());
    expect(Object.keys(e.payload).sort()).toEqual(
      ["userId", "studySessionId", "deleted", "date", "subjectId", "topicId", "questionCount", "correct", "wrong", "blank", "durationMin"].sort(),
    );
    const text = JSON.stringify(e);
    expect(text).not.toMatch(/taskId|free text|created_at|preparation/i);
  });

  it("durationMin may be null; deleted=true carries the last state", () => {
    const facts = base();
    const e = materializeStudySessionChangedV1(
      { ...facts, deleted: true, state: { ...facts.state, durationMin: null } },
      createRootStudySessionEventContext(),
    );
    expect(e.payload.deleted).toBe(true);
    expect(e.payload.durationMin).toBeNull();
    expect(e.payload.questionCount).toBe(20);
  });

  it("fails closed on a state the contract cannot represent, and on a sequence < 1 (never fabricated 0)", () => {
    const ctx = createRootStudySessionEventContext();
    expect(() => materializeStudySessionChangedV1({ ...base(), streamSequence: 0 }, ctx)).toThrow();
    expect(() => materializeStudySessionChangedV1({ ...base(), streamSequence: 1.5 }, ctx)).toThrow();
    const f = base();
    expect(() => materializeStudySessionChangedV1({ ...f, state: { ...f.state, topicId: "UPPER" } }, ctx)).toThrow();
    expect(() => materializeStudySessionChangedV1({ ...f, state: { ...f.state, date: "2026-02-30" } }, ctx)).toThrow();
    expect(() => materializeStudySessionChangedV1({ ...f, state: { ...f.state, durationMin: -1 } }, ctx)).toThrow();
  });

  it("carries the operation lineage unchanged (correlationId / causationId / trace) and one event id per event", () => {
    const ctx = { correlationId: "w4a-corr-1", causationId: "w4a-cause-1", traceparent: null, tracestate: null };
    const a = materializeStudySessionChangedV1(base(), ctx);
    const b = materializeStudySessionChangedV1(base(), ctx);
    expect(a.correlationId).toBe("w4a-corr-1");
    expect(a.causationId).toBe("w4a-cause-1");
    expect(a.eventId).not.toBe(b.eventId);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — the pure net-difference function", () => {
  const s = (id: string, over: Partial<StudySessionProjectionState> = {}): StudySessionProjectionState => ({
    studySessionId: id, date: "2026-09-08", subjectId: SUBJECT, topicId: TOPIC, questionCount: 10, correct: 7, wrong: 2, blank: 1, durationMin: 25, ...over,
  });
  const A = "00000000-0000-4000-8000-00000000000a";
  const B = "00000000-0000-4000-8000-00000000000b";
  const C = "00000000-0000-4000-8000-00000000000c";

  it("classifies added / changed / removed / unchanged and emits nothing for unchanged", () => {
    const changes = computeStudySessionNetDifference([s(A), s(B), s(C)], [s(B), s(C, { correct: 6, wrong: 3 }), s("00000000-0000-4000-8000-00000000000d")]);
    expect(changes.map((c) => [c.state.studySessionId.slice(-1), c.deleted])).toEqual([
      ["a", true], // removed → carries its LAST state
      ["c", false], // changed
      ["d", false], // added
    ]);
    expect(changes[0].state).toEqual(s(A));
    expect(changes[1].state.correct).toBe(6);
  });

  it("is sorted by studySessionId ascending regardless of input order, and identical inputs produce an empty difference", () => {
    const out = computeStudySessionNetDifference([], [s(C), s(A), s(B)]);
    expect(out.map((c) => c.state.studySessionId)).toEqual([A, B, C]);
    expect(computeStudySessionNetDifference([s(C), s(A)], [s(A), s(C)])).toEqual([]);
  });

  it("compares ids case-insensitively and rejects duplicate ids", () => {
    expect(computeStudySessionNetDifference([s(A.toUpperCase())], [s(A)])).toEqual([]);
    expect(() => computeStudySessionNetDifference([s(A), s(A)], [])).toThrow();
    expect(() => computeStudySessionNetDifference([], [s(B), s(B)])).toThrow();
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — create", () => {
  it("emits the existing completed v2 UNCHANGED plus a changed v1, one learner sequence, one correlation id", async () => {
    const u = learner();
    const res = await repos.studySessions.createStudySession(u, input());
    const sid = res.summary.id;

    const rows = await db.sql`SELECT event_type, aggregate_type, aggregate_id, contract_version, envelope FROM domain_outbox WHERE (aggregate_id = ${u} OR aggregate_id = ${sid}) AND event_type IN ('study.session.completed', 'study.session.changed')`;
    expect(rows).toHaveLength(2);
    const completed = rows.find((r) => String(r.event_type) === "study.session.completed")!;
    const changed = rows.find((r) => String(r.event_type) === "study.session.changed")!;

    // completed v2 — exactly as accepted M9.3: per-session aggregate, ids-only payload, no aggregateVersion
    const cEnv = parseEnvelope(completed.envelope) as unknown as Record<string, unknown>;
    expect(validateStudySessionCompletedV2Event(cEnv)).toBe(true);
    expect(String(completed.aggregate_type)).toBe("study_session");
    expect(String(completed.aggregate_id)).toBe(sid);
    expect(String(completed.contract_version)).toBe("2.0.0");
    expect(Object.keys(cEnv.payload as object).sort()).toEqual(["studySessionId", "subjectId", "topicId", "userId"]);
    expect(cEnv.aggregateVersion).toBeUndefined();

    // changed v1 — learner stream, state-after
    const chEnv = parseEnvelope(changed.envelope);
    expect(validateStudySessionChangedEvent(chEnv)).toBe(true);
    expect(String(changed.aggregate_type)).toBe("learner_study_sessions");
    expect(String(changed.aggregate_id)).toBe(u);
    expect(String(changed.contract_version)).toBe("1.0.0");
    expect(chEnv.aggregateVersion).toBe(1);
    expect(chEnv.payload).toMatchObject({ userId: u, studySessionId: sid, deleted: false, date: "2026-09-08", subjectId: SUBJECT, topicId: TOPIC, questionCount: 20, correct: 15, wrong: 3, blank: 2, durationMin: 40 });
    expect(chEnv.correlationId).toBe(cEnv.correlationId);
    expect(await streamSeq(u)).toBe(1);
  });

  it("a backdated session carries its STUDY DATE, not the time it was written", async () => {
    const u = learner();
    await repos.studySessions.createStudySession(u, input({ date: "2025-01-15" }));
    const [e] = await changedEvents(u);
    expect(e.payload.date).toBe("2025-01-15");
    expect(e.occurredAt.slice(0, 10)).not.toBe("2025-01-15");
  });

  it("the session, the sequence, the completed event and the changed event are ONE transaction (a failing changed-event insert rolls back all four)", async () => {
    const u = learner();
    await blockChangedOutboxInserts();
    await expectError(repos.studySessions.createStudySession(u, input()));
    await unblockChangedOutboxInserts();
    expect(await authoritative(u)).toEqual([]);
    expect(await streamSeq(u)).toBe(0);
    expect(await db.sql`SELECT 1 FROM domain_outbox WHERE aggregate_id = ${u}`).toHaveLength(0);
    expect((await db.sql`SELECT 1 FROM domain_outbox WHERE event_type = 'study.session.completed' AND envelope->'payload'->>'userId' = ${u}`)).toHaveLength(0);
    // no committed hole: the next create is sequence 1
    await repos.studySessions.createStudySession(u, input());
    expect((await changedEvents(u)).map((e) => e.aggregateVersion)).toEqual([1]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — update", () => {
  it("emits changed v1 with the RESULTING complete state, deleted=false, the next sequence — and no completed event", async () => {
    const u = learner();
    const { summary } = await repos.studySessions.createStudySession(u, input());
    await repos.studySessions.updateStudySession(u, { id: summary.id, subjectId: "turkce", topicId: TOPIC_2, questionCount: 30, correct: 20, wrong: 6, blank: 4, durationMin: null });
    const events = await changedEvents(u);
    expect(events.map((e) => e.aggregateVersion)).toEqual([1, 2]);
    expect(events[1].payload).toMatchObject({ userId: u, studySessionId: summary.id, deleted: false, date: "2026-09-08", subjectId: "turkce", topicId: TOPIC_2, questionCount: 30, correct: 20, wrong: 6, blank: 4, durationMin: null });
    expect((await db.sql`SELECT 1 FROM domain_outbox WHERE event_type = 'study.session.completed' AND aggregate_id = ${summary.id}`)).toHaveLength(1);
    await expectConverges(u);
  });

  it("every committed update emits exactly one event, even one that changes only fields outside the declared state (no diffing)", async () => {
    const u = learner();
    const { summary } = await repos.studySessions.createStudySession(u, input());
    await repos.studySessions.updateStudySession(u, { id: summary.id, subjectId: SUBJECT, topicId: TOPIC, taskId: randomUUID(), source: "only the free text changed", questionCount: 20, correct: 15, wrong: 3, blank: 2, durationMin: 40 });
    const events = await changedEvents(u);
    expect(events.map((e) => e.aggregateVersion)).toEqual([1, 2]);
    expect(events[1].payload).toMatchObject({ questionCount: 20, durationMin: 40 });
    expect(JSON.stringify(events[1])).not.toMatch(/free text changed/);
  });

  it("a missing target throws NOT_FOUND INSIDE the transaction: the sequence increment rolls back and no event persists", async () => {
    const u = learner();
    await repos.studySessions.createStudySession(u, input());
    const err = (await expectError(
      repos.studySessions.updateStudySession(u, { id: randomUUID(), subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0 }),
    )) as { code?: string };
    expect(err.code).toBe("NOT_FOUND");
    expect(await streamSeq(u)).toBe(1);
    expect((await changedEvents(u)).map((e) => e.aggregateVersion)).toEqual([1]);
  });

  it("the ownership semantics are preserved: another learner cannot update (NOT_FOUND) and consumes no sequence", async () => {
    const a = learner();
    const b = learner();
    const { summary } = await repos.studySessions.createStudySession(a, input());
    const err = (await expectError(
      repos.studySessions.updateStudySession(b, { id: summary.id, subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0 }),
    )) as { code?: string };
    expect(err.code).toBe("NOT_FOUND");
    expect(await streamSeq(b)).toBe(0);
    expect(await authoritative(a)).toHaveLength(1);
    expect((await authoritative(a))[0].questionCount).toBe(20);
  });

  it("a failing event insert rolls back the update, the sequence and the event", async () => {
    const u = learner();
    const { summary } = await repos.studySessions.createStudySession(u, input());
    await blockChangedOutboxInserts();
    await expectError(repos.studySessions.updateStudySession(u, { id: summary.id, subjectId: SUBJECT, topicId: TOPIC, questionCount: 5, correct: 5, wrong: 0, blank: 0 }));
    await unblockChangedOutboxInserts();
    expect((await authoritative(u))[0].questionCount).toBe(20);
    expect(await streamSeq(u)).toBe(1);
    expect((await changedEvents(u)).map((e) => e.aggregateVersion)).toEqual([1]);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — delete", () => {
  it("emits changed v1 deleted=true carrying the LAST authoritative state, removes the row, advances the sequence", async () => {
    const u = learner();
    const { summary } = await repos.studySessions.createStudySession(u, input({ durationMin: null }));
    await repos.studySessions.updateStudySession(u, { id: summary.id, subjectId: SUBJECT, topicId: TOPIC_2, questionCount: 8, correct: 4, wrong: 4, blank: 0, durationMin: 12 });
    await repos.studySessions.deleteStudySession(u, summary.id);
    expect(await authoritative(u)).toEqual([]);
    const events = await changedEvents(u);
    expect(events.map((e) => [e.aggregateVersion, e.payload.deleted])).toEqual([[1, false], [2, false], [3, true]]);
    expect(events[2].payload).toMatchObject({ studySessionId: summary.id, topicId: TOPIC_2, questionCount: 8, correct: 4, wrong: 4, blank: 0, durationMin: 12 });
    await expectConverges(u);
  });

  it("a missing target: NOT_FOUND, no committed sequence, no event", async () => {
    const u = learner();
    const { summary } = await repos.studySessions.createStudySession(u, input());
    const err = (await expectError(repos.studySessions.deleteStudySession(u, randomUUID()))) as { code?: string };
    expect(err.code).toBe("NOT_FOUND");
    expect(await streamSeq(u)).toBe(1);
    expect((await changedEvents(u)).map((e) => e.aggregateVersion)).toEqual([1]);
    expect((await authoritative(u))[0].studySessionId).toBe(summary.id);
  });

  it("a failing event insert rolls the delete back atomically (row, sequence, event)", async () => {
    const u = learner();
    const { summary } = await repos.studySessions.createStudySession(u, input());
    await blockChangedOutboxInserts();
    await expectError(repos.studySessions.deleteStudySession(u, summary.id));
    await unblockChangedOutboxInserts();
    expect(await authoritative(u)).toHaveLength(1);
    expect(await streamSeq(u)).toBe(1);
    expect(await changedEvents(u)).toHaveLength(1);
  });

  it("another learner cannot delete a session (NOT_FOUND, no sequence for them)", async () => {
    const a = learner();
    const b = learner();
    const { summary } = await repos.studySessions.createStudySession(a, input());
    const err = (await expectError(repos.studySessions.deleteStudySession(b, summary.id))) as { code?: string };
    expect(err.code).toBe("NOT_FOUND");
    expect(await streamSeq(b)).toBe(0);
    expect(await authoritative(a)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — delete → recreate of the SAME session id (no per-session revision, no tombstone)", () => {
  it("create → update → delete → recreate same id: strictly increasing learner sequences, the reducer converges", async () => {
    const u = learner();
    const { summary } = await repos.studySessions.createStudySession(u, input());
    const sid = summary.id;
    await repos.studySessions.updateStudySession(u, { id: sid, subjectId: SUBJECT, topicId: TOPIC, questionCount: 12, correct: 6, wrong: 6, blank: 0, durationMin: 10 });
    await repos.studySessions.deleteStudySession(u, sid);
    // an import may restore the same id (the existing identity rule: ids are client-supplied on import)
    await repos.backup.importBackup(u, { studySessions: [dto(u, { id: sid, questionCount: 9, correct: 9, wrong: 0, blank: 0, topicId: TOPIC_2 })] });

    const events = await changedEvents(u);
    expect(events.map((e) => [e.aggregateVersion, e.payload.studySessionId === sid, e.payload.deleted])).toEqual([
      [1, true, false],
      [2, true, false],
      [3, true, true],
      [4, true, false],
    ]);
    expect(await authoritative(u)).toEqual([expect.objectContaining({ studySessionId: sid, topicId: TOPIC_2, questionCount: 9 })]);
    await expectConverges(u);
  });

  it("snapshot @ the delete's sequence + the tail across the recreate converges; stale pre-W events are ignored by SEQUENCE, not by session", async () => {
    const u = learner();
    const { summary } = await repos.studySessions.createStudySession(u, input());
    await repos.studySessions.deleteStudySession(u, summary.id);
    const early = await snapshotAll(u); // W = 2, session absent
    expect(early.streamSequence).toBe(2);
    expect(early.items).toEqual([]);
    await repos.backup.importBackup(u, { studySessions: [dto(u, { id: summary.id })] });
    // the overlap contains the old create (seq 1) and delete (seq 2) again: both are duplicates (<= W)
    const reducer = reduce(u, early, shuffled(await changedEvents(u), 3));
    expect(reducer.state()).toEqual(await authoritative(u));
    expect(reducer.state()).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — importBackup (net difference, owner immutability)", () => {
  // distinct ids per learner so parallel learners never collide on the PRIMARY KEY
  const idsFor = (n: number) => Array.from({ length: n }, () => randomUUID()).sort();

  it("an IDENTICAL re-import emits NOTHING and does not advance the sequence", async () => {
    const u = learner();
    const ids = idsFor(3);
    await repos.backup.importBackup(u, { studySessions: ids.map((id) => dto(u, { id })) });
    const before = await changedEvents(u);
    const seqBefore = await streamSeq(u);
    expect(before.map((e) => e.aggregateVersion)).toEqual([1, 2, 3]);
    const exported = await repos.backup.exportBackup(u);
    await repos.backup.importBackup(u, { studySessions: exported.studySessions });
    expect(await changedEvents(u)).toHaveLength(3);
    expect(await streamSeq(u)).toBe(seqBefore);
    await expectConverges(u);
  });

  it("add / change / remove become one deterministic changed event each, with contiguous sequences, ascending ids and ONE correlation id", async () => {
    const u = learner();
    const [a, b, c, d] = idsFor(4);
    await repos.backup.importBackup(u, { studySessions: [a, b, c].map((id) => dto(u, { id })) });
    const early = await snapshotAll(u);
    expect(early.streamSequence).toBe(3);

    // keep a (unchanged), CHANGE b, REMOVE c, ADD d
    const next = [dto(u, { id: a }), dto(u, { id: b, questionCount: 5, correct: 5, wrong: 0, blank: 0 }), dto(u, { id: d })];
    await repos.backup.importBackup(u, { studySessions: next });

    const tail = (await changedEvents(u)).filter((e) => e.aggregateVersion > 3);
    expect(tail.map((e) => e.aggregateVersion)).toEqual([4, 5, 6]);
    const byId = new Map(tail.map((e) => [e.payload.studySessionId, e]));
    expect(byId.get(b)!.payload).toMatchObject({ deleted: false, questionCount: 5 });
    expect(byId.get(c)!.payload).toMatchObject({ deleted: true, questionCount: 10 }); // the LAST state
    expect(byId.get(d)!.payload.deleted).toBe(false);
    expect(byId.has(a)).toBe(false); // unchanged → nothing
    // deterministic order: ascending studySessionId across the allocated sequences
    const orderedIds = tail.map((e) => e.payload.studySessionId);
    expect(orderedIds).toEqual([...orderedIds].sort());
    // one operation → one correlation id; distinct event ids
    expect(new Set(tail.map((e) => e.correlationId)).size).toBe(1);
    expect(new Set(tail.map((e) => e.eventId)).size).toBe(3);
    await expectConverges(u, early);
  });

  it("an import is a state reconciliation, NOT a replay: no study.session.completed is emitted for imported rows", async () => {
    const u = learner();
    const ids = idsFor(2);
    await repos.backup.importBackup(u, { studySessions: ids.map((id) => dto(u, { id })) });
    expect((await db.sql`SELECT 1 FROM domain_outbox WHERE event_type = 'study.session.completed' AND envelope->'payload'->>'userId' = ${u}`)).toHaveLength(0);
    expect((await changedEvents(u)).length).toBe(2);
  });

  it("an import with no study sessions removes the learner's sessions as deleted=true events", async () => {
    const u = learner();
    const ids = idsFor(2);
    await repos.backup.importBackup(u, { studySessions: ids.map((id) => dto(u, { id })) });
    await repos.backup.importBackup(u, { studySessions: [] });
    expect(await authoritative(u)).toEqual([]);
    const events = await changedEvents(u);
    expect(events.slice(2).map((e) => [e.aggregateVersion, e.payload.deleted])).toEqual([[3, true], [4, true]]);
    await expectConverges(u);
  });

  it("sessions WITHOUT an id get server-generated ids and arrive as added events carrying those ids", async () => {
    const u = learner();
    const noId = { ...dto(u), id: undefined } as unknown as StudySessionDto;
    await repos.backup.importBackup(u, { studySessions: [noId] });
    const [row] = await authoritative(u);
    expect(row.studySessionId).toMatch(/^[0-9a-f-]{36}$/);
    const events = await changedEvents(u);
    expect(events).toHaveLength(1);
    expect(events[0].payload.studySessionId).toBe(row.studySessionId);
    await expectConverges(u);
  });

  it("PINNED existing behaviour — duplicate ids inside one payload resolve in array order (later fields win, the first created_at is kept)", async () => {
    const u = learner();
    const id = randomUUID();
    await repos.backup.importBackup(u, {
      studySessions: [
        dto(u, { id, questionCount: 10, correct: 10, wrong: 0, blank: 0, createdAt: "2026-01-01T00:00:00.000Z" }),
        dto(u, { id, questionCount: 4, correct: 1, wrong: 3, blank: 0, createdAt: "2026-02-02T00:00:00.000Z" }),
      ],
    });
    const rows = await db.sql`SELECT question_count, correct, wrong, created_at FROM study_sessions WHERE id = ${id}::uuid`;
    expect(rows).toHaveLength(1);
    expect([Number(rows[0].question_count), Number(rows[0].correct), Number(rows[0].wrong)]).toEqual([4, 1, 3]);
    expect(new Date(rows[0].created_at as string).toISOString()).toBe("2026-01-01T00:00:00.000Z");
    const events = await changedEvents(u);
    expect(events).toHaveLength(1);
    expect(events[0].payload).toMatchObject({ studySessionId: id, questionCount: 4, deleted: false });
    await expectConverges(u);
  });

  it("OWNER IMMUTABILITY — a session id owned by ANOTHER learner rejects the WHOLE import (no delete / insert / owner change / sequence / outbox row)", async () => {
    const a = learner();
    const b = learner();
    const { summary } = await repos.studySessions.createStudySession(a, input({ topicId: TOPIC_2, questionCount: 33, correct: 33, wrong: 0, blank: 0 }));
    const bKeep = randomUUID();
    await repos.backup.importBackup(b, { studySessions: [dto(b, { id: bKeep, questionCount: 7, correct: 7, wrong: 0, blank: 0 })] });
    const bSeq = await streamSeq(b);
    const bEvents = (await changedEvents(b)).length;
    const aBefore = await authoritative(a);
    const aSeq = await streamSeq(a);

    const err = await expectError(
      repos.backup.importBackup(b, { studySessions: [dto(b, { id: randomUUID() }), dto(b, { id: summary.id, questionCount: 1, correct: 1, wrong: 0, blank: 0 })] }),
    );
    expect((err as { code?: string }).code).toBe("CONFLICT");
    expect(detailCode(err)).toBe(STUDY_SESSION_OWNERSHIP_CONFLICT_CODE);

    // the error discloses nothing about the other learner's session
    const text = JSON.stringify({ message: (err as Error).message, details: (err as { details?: unknown }).details });
    expect(text).not.toContain(summary.id);
    expect(text).not.toContain(a);
    expect(text).not.toMatch(/sozcukte-anlam|33/);

    // A is untouched; B is exactly as before (its own session survived: nothing was deleted or inserted)
    expect(await authoritative(a)).toEqual(aBefore);
    expect(await streamSeq(a)).toBe(aSeq);
    const owner = await db.sql`SELECT user_id FROM study_sessions WHERE id = ${summary.id}::uuid`;
    expect(String(owner[0].user_id)).toBe(a);
    expect((await authoritative(b)).map((s) => s.studySessionId)).toEqual([bKeep]);
    expect(await streamSeq(b)).toBe(bSeq);
    expect(await changedEvents(b)).toHaveLength(bEvents);
  });

  it("owner immutability also holds when the foreign id is the only session and when it differs only by letter case", async () => {
    const a = learner();
    const b = learner();
    const { summary } = await repos.studySessions.createStudySession(a, input());
    const err = await expectError(repos.backup.importBackup(b, { studySessions: [dto(b, { id: summary.id.toUpperCase() })] }));
    expect(detailCode(err)).toBe(STUDY_SESSION_OWNERSHIP_CONFLICT_CODE);
    expect(await authoritative(b)).toEqual([]);
    expect(await streamSeq(b)).toBe(0);
  });

  it("a payload the contract cannot represent is rejected up front (BAD_REQUEST), nothing changes and no sequence is consumed", async () => {
    const u = learner();
    const keep = randomUUID();
    await repos.backup.importBackup(u, { studySessions: [dto(u, { id: keep })] });
    const seq = await streamSeq(u);
    for (const bad of [
      dto(u, { topicId: "UPPER" }),
      dto(u, { date: "2026-02-30" }),
      dto(u, { subjectId: "" }),
      dto(u, { questionCount: -1, correct: 0, wrong: 0, blank: 0 }),
      dto(u, { questionCount: 40000, correct: 40000, wrong: 0, blank: 0 }),
      dto(u, { questionCount: 10, correct: 1, wrong: 1, blank: 1 }),
      dto(u, { durationMin: -3 }),
      dto(u, { id: "not-a-uuid" }),
    ]) {
      const err = (await expectError(repos.backup.importBackup(u, { studySessions: [bad] }))) as { code?: string };
      expect(err.code, JSON.stringify(bad)).toBe("BAD_REQUEST");
    }
    expect((await authoritative(u)).map((s) => s.studySessionId)).toEqual([keep]);
    expect(await streamSeq(u)).toBe(seq);
  });

  it("a failing event insert rolls the WHOLE import back (rows, sequences, events)", async () => {
    const u = learner();
    const keep = randomUUID();
    await repos.backup.importBackup(u, { studySessions: [dto(u, { id: keep })] });
    const seq = await streamSeq(u);
    await blockChangedOutboxInserts();
    await expectError(repos.backup.importBackup(u, { studySessions: [dto(u, { id: randomUUID() }), dto(u, { id: randomUUID() })] }));
    await unblockChangedOutboxInserts();
    expect((await authoritative(u)).map((s) => s.studySessionId)).toEqual([keep]);
    expect(await streamSeq(u)).toBe(seq);
  });

  it("a LARGE synthetic import is deterministic: N added events, contiguous 1..N, snapshot paginates to the same state", async () => {
    const u = learner();
    const N = 1200;
    const ids = idsFor(N);
    await repos.backup.importBackup(u, { studySessions: ids.map((id, i) => dto(u, { id, questionCount: 1 + (i % 50), correct: 1 + (i % 50), wrong: 0, blank: 0 })) });
    const events = await changedEvents(u);
    expect(events).toHaveLength(N);
    expect(events.map((e) => e.aggregateVersion)).toEqual(Array.from({ length: N }, (_, i) => i + 1));
    expect(events.map((e) => e.payload.studySessionId)).toEqual(ids); // ascending-id allocation order
    const snap = await snapshotAll(u, 200);
    expect(snap.pages).toBe(6);
    expect(snap.streamSequence).toBe(N);
    expect(snap.items).toEqual(await authoritative(u));
    await expectConverges(u);
  }, 120_000);
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — the source snapshot (progress.getStudySessionSnapshot v1)", () => {
  it("a learner whose sessions PREDATE the stream snapshots at W = 0 (no history fabricated); the first mutation is then sequence 1", async () => {
    const u = learner();
    const legacyIds = [randomUUID(), randomUUID()].sort();
    for (const id of legacyIds) {
      await db.sql`
        INSERT INTO study_sessions (id, user_id, date, subject_id, topic_id, question_count, correct, wrong, blank)
        VALUES (${id}::uuid, ${u}::uuid, '2026-03-01'::date, ${SUBJECT}, ${TOPIC}, 4, 4, 0, 0)
      `;
    }
    expect(await streamSeq(u)).toBe(0); // no stream row
    const snap = await snapshotAll(u);
    expect(snap.streamSequence).toBe(0);
    expect(snap.items.map((s) => s.studySessionId)).toEqual(legacyIds);
    // the snapshot is READ-ONLY: it created no stream row
    expect((await db.sql`SELECT 1 FROM study_session_stream WHERE user_id = ${u}::uuid`)).toHaveLength(0);

    await repos.studySessions.createStudySession(u, input());
    expect((await changedEvents(u)).map((e) => e.aggregateVersion)).toEqual([1]);
    expect((await snapshotAll(u)).streamSequence).toBe(1);
    // baseline @ 0 + the whole tail converges although the legacy rows have no events
    await expectConverges(u, { streamSequence: 0, items: snap.items, restarts: 0, pages: 1 });
  });

  it("an empty learner: W = 0, no items, no next cursor", async () => {
    const u = learner();
    const page = await repos.studySessionSource!.getStudySessionSnapshot({ userId: u });
    expect(page).toEqual({ userId: u, streamSequence: 0, items: [], nextCursor: null });
    expect(isGetStudySessionSnapshotResponse(page)).toBe(true);
  });

  it("keyset pagination: stable ascending ids, one W on every page, no duplicates or gaps, the union is the authoritative state", async () => {
    const u = learner();
    const ids = Array.from({ length: 7 }, () => randomUUID()).sort();
    await repos.backup.importBackup(u, { studySessions: ids.map((id) => dto(u, { id })) });
    const snap = await snapshotAll(u, 3);
    expect(snap.pages).toBe(3);
    expect(snap.items.map((s) => s.studySessionId)).toEqual(ids);
    expect(snap.items).toEqual(await authoritative(u));
    const exact = await snapshotAll(u, 7); // limit == count: ONE page, no empty trailing page
    expect(exact.pages).toBe(1);
    const one = await repos.studySessionSource!.getStudySessionSnapshot({ userId: u, limit: 7 });
    expect(one.nextCursor).toBeNull();
    for (const page of [await repos.studySessionSource!.getStudySessionSnapshot({ userId: u, limit: 3 })]) {
      expect(isGetStudySessionSnapshotResponse(page)).toBe(true);
      expect(page.items).toHaveLength(3);
      expect(page.nextCursor).not.toBeNull();
      expect(Object.keys(page.items[0]).sort()).toEqual(["blank", "correct", "date", "durationMin", "questionCount", "studySessionId", "subjectId", "topicId", "wrong"]);
    }
  });

  it("the page size is bounded 1..200 (the existing accepted study-session list bound); the maximum is the default", async () => {
    const u = learner();
    for (const bad of [0, 201, -1, 1.5]) {
      const err = (await expectError(repos.studySessionSource!.getStudySessionSnapshot({ userId: u, limit: bad }))) as { code?: string };
      expect(err.code, String(bad)).toBe("BAD_REQUEST");
    }
    expect((await repos.studySessionSource!.getStudySessionSnapshot({ userId: u, limit: 200 })).items).toEqual([]);
  });

  it("CURSOR BINDING — a cursor issued for learner A is rejected (INVALID_CURSOR) for learner B", async () => {
    const a = learner();
    const b = learner();
    await repos.backup.importBackup(a, { studySessions: [dto(a), dto(a), dto(a)] });
    await repos.backup.importBackup(b, { studySessions: [dto(b), dto(b), dto(b)] });
    const page = await repos.studySessionSource!.getStudySessionSnapshot({ userId: a, limit: 1 });
    expect(page.nextCursor).not.toBeNull();
    const err = await expectError(repos.studySessionSource!.getStudySessionSnapshot({ userId: b, cursor: page.nextCursor!, limit: 1 }));
    expect(err).toBeInstanceOf(StudySessionSnapshotInvalidCursorError);
    // and it still continues for A
    const next = await repos.studySessionSource!.getStudySessionSnapshot({ userId: a, cursor: page.nextCursor!, limit: 1 });
    expect(next.items).toHaveLength(1);
  });

  it("malformed / forged cursors are INVALID_CURSOR before any database work", async () => {
    const u = learner();
    const valid = encodeStudySessionSnapshotCursor({ userId: u, after: randomUUID(), w: 0 });
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
    const good = { v: 1, u, a: randomUUID(), w: 0 };
    const forged = [
      "not base64!",
      "%%%",
      valid + "A", // non-canonical re-encoding
      b64({ ...good, v: 2 }),
      b64({ ...good, u: randomUUID() }),
      b64({ ...good, a: "x" }),
      b64({ ...good, w: -1 }),
      b64({ ...good, w: 1.5 }),
      b64({ ...good, extra: 1 }),
      b64({ v: 1, u, a: good.a }),
      b64([1, 2, 3]),
      b64("string"),
      Buffer.from("{not json", "utf8").toString("base64url"),
      "a".repeat(513),
    ];
    for (const cursor of forged) {
      expect(() => decodeStudySessionSnapshotCursor(cursor, u), cursor.slice(0, 40)).toThrow(StudySessionSnapshotInvalidCursorError);
    }
    expect(decodeStudySessionSnapshotCursor(valid, u)).toMatchObject({ w: 0 });
    expect(decodeStudySessionSnapshotCursor(valid, u.toUpperCase())).toMatchObject({ w: 0 }); // user binding is case-insensitive
    await expectError(repos.studySessionSource!.getStudySessionSnapshot({ userId: u, cursor: "not base64!" }));
  });

  it("SNAPSHOT_STALE — a continuation page after a mutation fails closed; a restart converges", async () => {
    const u = learner();
    const ids = Array.from({ length: 5 }, () => randomUUID()).sort();
    await repos.backup.importBackup(u, { studySessions: ids.map((id) => dto(u, { id })) });
    const first = await repos.studySessionSource!.getStudySessionSnapshot({ userId: u, limit: 2 });
    const w = first.streamSequence;

    await repos.studySessions.createStudySession(u, input()); // the stream moves
    const err = await expectError(repos.studySessionSource!.getStudySessionSnapshot({ userId: u, cursor: first.nextCursor!, limit: 2 }));
    expect(err).toBeInstanceOf(StudySessionSnapshotStaleError);

    // pages are never stitched across states; a restart reaches the new W and the new state
    const restarted = await snapshotAll(u, 2);
    expect(restarted.streamSequence).toBe(w + 1);
    expect(restarted.items).toEqual(await authoritative(u));
  });

  it("a FORGED watermark in a cursor is stale (it must equal the learner's CURRENT sequence)", async () => {
    const u = learner();
    await repos.backup.importBackup(u, { studySessions: [dto(u), dto(u), dto(u)] });
    const page = await repos.studySessionSource!.getStudySessionSnapshot({ userId: u, limit: 1 });
    const parsed = decodeStudySessionSnapshotCursor(page.nextCursor!, u);
    for (const w of [parsed.w + 1, 0, parsed.w + 1000]) {
      const forged = encodeStudySessionSnapshotCursor({ userId: u, after: parsed.after, w });
      await expect(repos.studySessionSource!.getStudySessionSnapshot({ userId: u, cursor: forged, limit: 1 })).rejects.toBeInstanceOf(StudySessionSnapshotStaleError);
    }
  });

  it("fails closed on a row the neutral contract cannot represent (never emits it)", async () => {
    const u = learner();
    await db.sql`
      INSERT INTO study_sessions (id, user_id, date, subject_id, topic_id, question_count, correct, wrong, blank)
      VALUES (${randomUUID()}::uuid, ${u}::uuid, '2026-03-01'::date, ${SUBJECT}, 'NOT_A_CANONICAL_KEY', 1, 1, 0, 0)
    `;
    await expect(repos.studySessionSource!.getStudySessionSnapshot({ userId: u })).rejects.toThrow(/not representable/);
  });

  it("the snapshot carries no preparation id, task link or free-text source", async () => {
    const u = learner();
    await repos.studySessions.createStudySession(u, input({ taskId: randomUUID(), source: "secret free text" }));
    const page = await repos.studySessionSource!.getStudySessionSnapshot({ userId: u });
    const text = JSON.stringify(page);
    expect(text).not.toMatch(/preparation|taskId|secret free text|"source"/i);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — relay allow-list fence (SOURCE_CONTRACTS)", () => {
  // The relay claims / drains the WHOLE source outbox, so (like the M9.3 relay tests) start from an empty one.
  beforeEach(async () => {
    await db.sql`DELETE FROM domain_outbox`;
    await backbone.sql`DELETE FROM event_backbone.consumer_receipts`;
    await backbone.sql`DELETE FROM event_backbone.messages`;
  });
  afterEach(async () => {
    await db.sql`DELETE FROM domain_outbox`;
    await backbone.sql`DELETE FROM event_backbone.messages`;
  });

  it("registers study.session.changed v1 next to completed v2 (and, since W4-N, review.item.changed v1), and nothing else", () => {
    // Evolved by exact entry: W4-N adds exactly `review.item.changed` (proven in review-item-source-relay.test.ts).
    expect(SOURCE_CONTRACTS.map((c) => c.eventType).sort()).toEqual([
      "review.item.changed",
      "sr.item.state.changed",
      "sr.review.recorded",
      "study.session.changed",
      "study.session.completed",
      "study.session.state.changed",
      "topic.progress.changed",
      "wrong.answer.changed",
    ]);
    const changed = SOURCE_CONTRACTS.find((c) => c.eventType === "study.session.changed")!;
    expect(changed.isApprovedVersion("1.0.0")).toBe(true);
    expect(changed.isApprovedVersion("2.0.0")).toBe(false);
    expect(changed.expectedAggregateType).toBe("learner_study_sessions");
    const completed = SOURCE_CONTRACTS.find((c) => c.eventType === "study.session.completed")!;
    expect(completed.isApprovedVersion("2.0.0")).toBe(true);
    expect(completed.isApprovedVersion("1.0.0")).toBe(false);
  });

  async function claimedRows(u: string) {
    const rows = await claimOutboxBatch(db.sql, 200);
    return rows.filter((r) => r.aggregateId === u || (r.envelope as { payload?: { userId?: string } })?.payload?.userId === u);
  }

  it("the fence accepts the exact registered events a create produced (changed v1 AND completed v2)", async () => {
    const u = learner();
    await repos.studySessions.createStudySession(u, input());
    const rows = (await claimedRows(u)).filter((r) => r.eventType === "study.session.changed" || r.eventType === "study.session.completed");
    expect(rows.map((r) => r.eventType).sort()).toEqual(["study.session.changed", "study.session.completed"]);
    for (const row of rows) expect(checkProgressSourceRow(row), row.eventType).toEqual({ ok: true });
  });

  it("the fence still fails closed on unknown / unapproved / inconsistent rows", async () => {
    const u = learner();
    await repos.studySessions.createStudySession(u, input());
    const changed = (await claimedRows(u)).find((r) => r.eventType === "study.session.changed")!;
    const env = changed.envelope as Record<string, unknown>;
    const mutate = (over: Record<string, unknown>, rowOver: Record<string, unknown> = {}) => ({
      ...changed,
      ...rowOver,
      envelope: { ...env, ...over },
    });
    const rejected = [
      checkProgressSourceRow({ ...changed, eventType: "study.session.updated", envelope: { ...env, type: "study.session.updated" } }), // unknown type
      checkProgressSourceRow({ ...changed, eventType: "study.session.deleted", envelope: { ...env, type: "study.session.deleted" } }),
      checkProgressSourceRow(mutate({ version: "2.0.0" }, { contractVersion: "2.0.0" })), // unapproved major
      checkProgressSourceRow(mutate({ aggregateType: "study_session" }, { aggregateType: "study_session" })), // wrong ordered aggregate
      checkProgressSourceRow(mutate({ aggregateId: randomUUID() }, { aggregateId: "x" })), // row↔envelope mismatch
      checkProgressSourceRow(mutate({ aggregateVersion: undefined })), // aggregateVersion REQUIRED
      checkProgressSourceRow(mutate({ aggregateVersion: 0 })),
      checkProgressSourceRow(mutate({ producer: "kpss-core" })),
    ];
    for (const r of rejected) expect(r.ok).toBe(false);
    // aggregateId must equal the owning learner (a cross-field rule JSON Schema cannot express)
    const other = randomUUID();
    const wrongStream = checkProgressSourceRow(mutate({ aggregateId: other }, { aggregateId: other }));
    expect(wrongStream.ok).toBe(false);
  });

  it("the relay publishes both registered events end-to-end and still refuses an unregistered type (it stays unprocessed)", async () => {
    const u = learner();
    await repos.studySessions.createStudySession(u, input());
    const changedRow = (await db.sql`SELECT envelope FROM domain_outbox WHERE event_type = 'study.session.changed' AND aggregate_id = ${u}`)[0];
    const env = parseEnvelope(changedRow.envelope) as unknown as Record<string, unknown>;
    const bogusId = randomUUID();
    await db.sql`
      INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
      VALUES (${bogusId}::uuid, 'study.session.updated', '1.0.0', 'learner_study_sessions', ${u},
              ${JSON.stringify({ ...env, eventId: bogusId, type: "study.session.updated" })}::jsonb)
    `;
    const real = new PostgresEventBackbone(backbone.sql);
    const result = await relayDrainOnce(db.sql, real);
    expect(result.published).toBeGreaterThanOrEqual(2);
    const published = await backbone.sql`SELECT event_type FROM event_backbone.messages WHERE aggregate_id = ${u} OR event_type = 'study.session.completed'`;
    expect(published.map((r) => String(r.event_type))).toEqual(expect.arrayContaining(["study.session.changed", "study.session.completed"]));
    expect((await backbone.sql`SELECT 1 FROM event_backbone.messages WHERE event_id = ${bogusId}::uuid`)).toHaveLength(0);
    const [bogus] = await db.sql`SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${bogusId}::uuid`;
    expect(bogus.processed_at).toBeNull();
    expect(Number(bogus.attempt_count)).toBe(1);
    expect(String(bogus.last_error)).toMatch(/source-authority/);
    await db.sql`DELETE FROM domain_outbox WHERE event_id = ${bogusId}::uuid`;
    await backbone.sql`DELETE FROM event_backbone.messages WHERE aggregate_id = ${u}`;
    await backbone.sql`DELETE FROM event_backbone.messages WHERE event_type = 'study.session.completed' AND envelope->'payload'->>'userId' = ${u}`;
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — source-write-path regression guard + out-of-band inventory", () => {
  const SRC = fileURLToPath(new URL("../", import.meta.url));
  const REPO_ROOT = path.resolve(SRC, "../../..");
  const WRITE_RE = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:ONLY\s+)?(?:public\.)?study_sessions\b/gi;
  const REQUIRED_WRITERS = ["createStudySession", "updateStudySession", "deleteStudySession", "importBackup"];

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

  it("the ONLY runtime writers of study_sessions are create / update / delete / importBackup in the Postgres repository", () => {
    const writers = new Map<string, Set<string>>();
    for (const file of walk(SRC)) {
      const source = readFileSync(file, "utf8");
      const ms = methods(source);
      for (const m of source.matchAll(WRITE_RE)) {
        const idx = m.index ?? 0;
        const owner = ms.find((x) => x.start <= idx && idx < x.end)?.name ?? "<module>";
        const rel = path.relative(SRC, file).split(path.sep).join("/");
        if (!writers.has(rel)) writers.set(rel, new Set());
        writers.get(rel)!.add(owner);
      }
    }
    expect([...writers.keys()]).toEqual(["adapters/postgres-progress-repository.ts"]);
    expect([...writers.get("adapters/postgres-progress-repository.ts")!].sort()).toEqual([...REQUIRED_WRITERS].sort());
  });

  it("every runtime writer allocates/locks the learner stream FIRST, in its own transaction, and writes a changed event in the same body", () => {
    const file = path.join(SRC, "adapters/postgres-progress-repository.ts");
    const source = readFileSync(file, "utf8");
    const ms = methods(source);
    for (const name of REQUIRED_WRITERS) {
      const m = ms.find((x) => x.name === name)!;
      const body = source.slice(m.start, m.end);
      const lockAt = Math.min(
        ...["allocateStudySessionStreamSequences(", "lockStudySessionStream("].map((t) => (body.includes(t) ? body.indexOf(t) : Number.POSITIVE_INFINITY)),
      );
      const firstWrite = body.search(new RegExp(WRITE_RE.source, "i"));
      expect(Number.isFinite(lockAt), `${name}: no stream lock/allocation`).toBe(true);
      expect(lockAt, `${name}: the stream row must be locked BEFORE the first study_sessions write`).toBeLessThan(firstWrite);
      expect(body, `${name}: runs in one DB transaction`).toContain("this.sql.begin(");
      expect(body, `${name}: materializes the changed event`).toContain("materializeStudySessionChangedV1(");
      expect(body, `${name}: persists it in the same transaction`).toContain("insertProgressOutboxEvent(");
      // no application-level dual write: nothing outside the transaction callback touches the outbox
      expect(body, `${name}: no raw publish`).not.toMatch(/\.publish\(/);
    }
    // the existing completed v2 stays only in create
    for (const m of ms) {
      const body = source.slice(m.start, m.end);
      if (body.includes("materializeStudySessionCompletedV2(")) expect(m.name).toBe("createStudySession");
    }
  });

  it("OUT-OF-BAND writers are inventoried and classified RESNAPSHOT_REQUIRED (no fabricated changed events)", () => {
    const scriptsDir = path.join(REPO_ROOT, "scripts");
    const writers: string[] = [];
    for (const name of readdirSync(scriptsDir)) {
      if (!name.endsWith(".ts") && !name.endsWith(".mjs")) continue;
      const source = readFileSync(path.join(scriptsDir, name), "utf8");
      if (/study_sessions/.test(source) && /\b(UPDATE|INSERT\s+INTO|DELETE\s+FROM)\b/.test(source)) writers.push(name);
    }
    const CLASSIFIED: Record<string, string> = {
      // one-time curriculum-identity rewrite of study_sessions.subject_id / topic_id (declared state fields)
      "backfill-curriculum-identity.ts": "RESNAPSHOT_REQUIRED",
    };
    expect(writers.sort()).toEqual(Object.keys(CLASSIFIED).sort());
    const backfill = readFileSync(path.join(scriptsDir, "backfill-curriculum-identity.ts"), "utf8");
    expect(backfill).not.toMatch(/study_session_stream|study\.session\.changed/);
  });

  it("no OTHER service writes the Progress-owned study_sessions", () => {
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
        expect(readFileSync(file, "utf8").match(WRITE_RE) ?? [], file).toEqual([]);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — R9 gap discipline (the contract does NOT allow gap skipping)", () => {
  it("applied = 10, incoming = 12 → GAP / resnapshot-needed; 12 is NOT applied even though its payload is a complete state for one session", async () => {
    const u = learner();
    const ids = Array.from({ length: 12 }, () => randomUUID());
    const sessions: StudySessionDto[] = [];
    for (const id of ids) {
      sessions.push(dto(u, { id }));
      await repos.backup.importBackup(u, { studySessions: [...sessions] }); // one added session → one event per import
    }
    const events = await changedEvents(u);
    expect(events.map((e) => e.aggregateVersion)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));

    const reducer = new LearnerStreamReducer(u);
    for (const e of events.slice(0, 10)) expect(reducer.offer(e)).toBe("APPLIED");
    expect(reducer.lastApplied).toBe(10);
    const before = reducer.state();

    expect(reducer.offer(events[11])).toBe("BUFFERED_GAP"); // sequence 12 after 10
    expect(reducer.lastApplied).toBe(10);
    expect(reducer.state()).toEqual(before); // the session of event 12 was NOT applied across the gap
    expect(reducer.gapSequences()).toEqual([11]);
    expect(reducer.needsResnapshot()).toBe(true);

    // out-of-order delivery is tolerated by BUFFERING, never by skipping: 11 arrives → 11 then 12 apply
    expect(reducer.offer(events[10])).toBe("APPLIED");
    expect(reducer.lastApplied).toBe(12);
    expect(reducer.needsResnapshot()).toBe(false);
    expect(reducer.state()).toEqual(await authoritative(u));
  });

  it("a hole in the middle is reported as the exact missing sequences and never skipped", async () => {
    const u = learner();
    const sessions: StudySessionDto[] = [];
    for (let i = 0; i < 6; i++) {
      sessions.push(dto(u));
      await repos.backup.importBackup(u, { studySessions: [...sessions] });
    }
    const events = await changedEvents(u);
    const reducer = new LearnerStreamReducer(u);
    for (const e of events.filter((x) => x.aggregateVersion !== 3 && x.aggregateVersion !== 4)) reducer.offer(e);
    expect(reducer.lastApplied).toBe(2);
    expect(reducer.gapSequences()).toEqual([3, 4]);
    expect(reducer.needsResnapshot()).toBe(true);
    // re-snapshot reconciles (the contractual recovery): snapshot @ W + tail converges
    const snap = await snapshotAll(u);
    const recovered = reduce(u, snap, events);
    expect(recovered.needsResnapshot()).toBe(false);
    expect(recovered.state()).toEqual(await authoritative(u));
  });

  it("duplicates and overlap (<= last applied) are ignored; a malformed event is rejected and never applied", async () => {
    const u = learner();
    await repos.studySessions.createStudySession(u, input());
    await repos.studySessions.createStudySession(u, input({ topicId: TOPIC_2 }));
    const events = await changedEvents(u);
    const reducer = new LearnerStreamReducer(u);
    expect(reducer.offer(events[0])).toBe("APPLIED");
    expect(reducer.offer(events[0])).toBe("DUPLICATE");
    expect(reducer.offer({ ...events[1], aggregateVersion: undefined })).toBe("REJECTED");
    expect(reducer.offer({ ...events[1], aggregateId: randomUUID() })).toBe("REJECTED"); // another learner's stream
    expect(reducer.offer(events[1])).toBe("APPLIED");
    expect(reducer.state()).toEqual(await authoritative(u));
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — snapshot @ W + tail converges to the authoritative state (self-consistency)", () => {
  async function ops(u: string): Promise<{ a: string; b: string }> {
    const a = (await repos.studySessions.createStudySession(u, input())).summary.id;
    const b = (await repos.studySessions.createStudySession(u, input({ topicId: TOPIC_2, date: "2024-12-31" }))).summary.id;
    await repos.studySessions.updateStudySession(u, { id: a, subjectId: SUBJECT, topicId: TOPIC_2, questionCount: 9, correct: 9, wrong: 0, blank: 0, durationMin: null });
    return { a, b };
  }

  it("create / update / delete / delete→recreate / backdated, snapshot taken MID-WAY (the overlap contains events <= W)", async () => {
    const u = learner();
    const { a, b } = await ops(u);
    const early = await snapshotAll(u, 1); // W = 3
    expect(early.streamSequence).toBe(3);
    await repos.studySessions.deleteStudySession(u, a);
    await repos.backup.importBackup(u, { studySessions: [dto(u, { id: b, topicId: TOPIC }), dto(u, { id: a, date: "2020-02-29" })] });
    await repos.studySessions.createStudySession(u, input({ date: "2019-07-01" }));
    await expectConverges(u, early);
    await expectConverges(u); // from the empty baseline too
  });

  it("import identical / partial change / removal are all consistent", async () => {
    const u = learner();
    await ops(u);
    const early = await snapshotAll(u);
    const exported = await repos.backup.exportBackup(u);
    await repos.backup.importBackup(u, { studySessions: exported.studySessions }); // identical
    const [first, ...rest] = exported.studySessions;
    await repos.backup.importBackup(u, { studySessions: [{ ...first, questionCount: 3, correct: 3, wrong: 0, blank: 0 }, ...rest] }); // partial change
    await repos.backup.importBackup(u, { studySessions: rest }); // removal
    await expectConverges(u, early);
  });

  it("duplicate events, out-of-order delivery and a full retry of the tail all converge", async () => {
    const u = learner();
    await ops(u);
    const early = await snapshotAll(u);
    await repos.studySessions.createStudySession(u, input({ topicId: TOPIC_2 }));
    await repos.backup.importBackup(u, { studySessions: [] });
    const events = await changedEvents(u);
    for (const order of [events, [...events].reverse(), shuffled(events, 11), shuffled(events, 23)]) {
      const withDuplicates = [...order, ...order]; // at-least-once: every event delivered TWICE
      const reducer = reduce(u, early, withDuplicates);
      expect(reducer.needsResnapshot()).toBe(false);
      expect(reducer.state()).toEqual(await authoritative(u));
    }
  });

  it("a MISSING sequence is detected and a re-snapshot converges; a stale pagination restart converges", async () => {
    const u = learner();
    await ops(u);
    const events = await changedEvents(u);
    const lossy = new LearnerStreamReducer(u);
    for (const e of events.filter((x) => x.aggregateVersion !== 2)) lossy.offer(e);
    expect(lossy.gapSequences()).toEqual([2]);
    expect(lossy.needsResnapshot()).toBe(true);
    const snap = await snapshotAll(u, 1);
    expect(reduce(u, snap, events).state()).toEqual(await authoritative(u));
  });

  it("a poison event is quarantined without stalling any learner's stream; the other learner continues", async () => {
    const a = learner();
    const b = learner();
    await ops(a);
    await ops(b);
    const router = new TestStreamRouter();
    const all = [...(await changedEvents(a)), ...(await changedEvents(b))];
    const poison = { ...all[0], aggregateVersion: "NaN", payload: { garbage: true } };
    for (const e of shuffled([...all, poison, { not: "an event" }], 5)) router.route(e);
    expect(router.quarantine).toHaveLength(2);
    for (const u of [a, b]) {
      expect(router.reducerFor(u).state()).toEqual(await authoritative(u));
      expect(router.reducerFor(u).needsResnapshot()).toBe(false);
    }
  });

  it("an attempt to import a foreign-owned id changes neither learner's state; the stream stays contiguous afterwards", async () => {
    const a = learner();
    const b = learner();
    const { a: sid } = await ops(a);
    const aSeq = await streamSeq(a);
    await expectError(repos.backup.importBackup(b, { studySessions: [dto(b, { id: sid })] }));
    await repos.studySessions.createStudySession(b, input());
    for (const [u, expectedSeq] of [[a, aSeq], [b, 1]] as const) {
      expect(await streamSeq(u)).toBe(expectedSeq);
      await expectConverges(u);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-A — the internal snapshot route: authentication, scoping and transport mapping", () => {
  // W4-E: the route authorizes the CALLER, so the snapshot's one legitimate consumer (read-api) is the caller under test and the
  // registry carries other registered workloads too. The snapshot assertions below are unchanged; the caller-authorization
  // matrix lives in snapshot-caller-authorization.test.ts.
  const CALLER = "read-api";
  const CRED = "synthetic-w4a-projection-to-progress-credential";
  const PLANNER_CRED = "synthetic-w4a-planner-to-progress-credential";
  const CORE_CRED = "synthetic-w4a-core-to-progress-credential";
  const REGISTRY = JSON.stringify({ [CALLER]: CRED, "planner-api": PLANNER_CRED, core: CORE_CRED });
  const OTHER_CRED = "synthetic-w4a-other-credential";
  const LEGACY = "synthetic-w4a-legacy-shared-secret";
  const USER_A = "11111111-aaaa-4000-8000-0000000a0001";
  const USER_B = "22222222-bbbb-4000-8000-0000000b0002";
  const TOKEN_A = "w4a-jwt-user-a";

  let app: ProgressAppInstance;
  let base: string;
  let metrics: RedMetricsRegistry;

  const svc = (extra: Record<string, string> = {}) => createServiceAuthHeaders({ callerId: CALLER, credential: CRED }, extra);
  const snap = (qs: string, headers: Record<string, string> = svc()) => fetch(`${base}/v1/internal/progress/study-sessions/snapshot?${qs}`, { headers });

  beforeAll(async () => {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN_A, { sub: USER_A, email: "a@kpss.test", role: "authenticated" });
    metrics = new RedMetricsRegistry();
    app = createProgressApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-progress-w4a-test",
        serviceAuthCallersJson: REGISTRY,
        serviceSecret: LEGACY,
      },
      verifier,
      repositories: createPostgresProgressRepositories(db.sql),
      metricsRegistry: metrics,
    });
    const { port } = await app.server.listen(0);
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await db.sql`DELETE FROM domain_outbox WHERE aggregate_id = ANY(${[USER_A, USER_B]}::text[]) OR envelope->'payload'->>'userId' = ANY(${[USER_A, USER_B]}::text[])`;
    await db.sql`DELETE FROM study_sessions WHERE user_id = ANY(${[USER_A, USER_B]}::uuid[])`;
    await db.sql`DELETE FROM study_session_stream WHERE user_id = ANY(${[USER_A, USER_B]}::uuid[])`;
    await app.close();
  });

  it("serves the allowlisted read-api caller; the body conforms to the neutral response and carries W", async () => {
    await db.sql`DELETE FROM study_sessions WHERE user_id = ${USER_A}::uuid`;
    await db.sql`DELETE FROM study_session_stream WHERE user_id = ${USER_A}::uuid`;
    await repos.backup.importBackup(USER_A, { studySessions: [dto(USER_A), dto(USER_A)] });
    const res = await snap(`userId=${USER_A}&limit=1`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(isGetStudySessionSnapshotResponse(body)).toBe(true);
    expect(body.streamSequence).toBe(2);
    expect(body.items).toHaveLength(1);
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("is NOT reachable without internal service authentication (fail closed), including by an end-user JWT for ANY learner", async () => {
    expect((await snap(`userId=${USER_A}`, {})).status).toBe(403);
    // learner A's own valid JWT: not accepted (the route is system-caller only) …
    const jwtA = { Authorization: `Bearer ${TOKEN_A}` };
    expect((await snap(`userId=${USER_A}`, jwtA)).status).toBe(403);
    // … and A cannot read learner B's slice by naming B
    expect((await snap(`userId=${USER_B}`, jwtA)).status).toBe(403);
    // an x-user-id style header is not an authentication mechanism
    expect((await snap(`userId=${USER_B}`, { "x-user-id": USER_A })).status).toBe(403);
    expect((await snap(`userId=${USER_B}`, { ...jwtA, "x-user-id": USER_B })).status).toBe(403);
  });

  it("rejects an unregistered internal caller, a wrong pair credential, caller impersonation and the Stage-0 legacy secret in strict mode", async () => {
    const attempts = [
      createServiceAuthHeaders({ callerId: "w4a-unregistered", credential: CRED }),
      createServiceAuthHeaders({ callerId: CALLER, credential: OTHER_CRED }),
      createServiceAuthHeaders({ callerId: "w4a-unregistered", credential: OTHER_CRED }),
      { "x-service-auth": LEGACY },
      { "x-service-caller": CALLER },
    ];
    for (const headers of attempts) expect((await snap(`userId=${USER_A}`, headers)).status, JSON.stringify(Object.keys(headers))).toBe(403);
  });

  it("validates its query strictly (400): userId UUID, limit 1..200, cursor length", async () => {
    for (const qs of ["", "userId=not-a-uuid", `userId=${USER_A}&limit=0`, `userId=${USER_A}&limit=201`, `userId=${USER_A}&limit=abc`, `userId=${USER_A}&limit=1.5`, `userId=${USER_A}&cursor=`, `userId=${USER_A}&cursor=${"a".repeat(513)}`]) {
      expect((await snap(qs)).status, qs).toBe(400);
    }
  });

  it("INVALID_CURSOR (400, typed detail code): a cursor issued for learner A cannot continue for learner B", async () => {
    await repos.backup.importBackup(USER_B, { studySessions: [dto(USER_B), dto(USER_B)] });
    const first = await (await snap(`userId=${USER_A}&limit=1`)).json();
    const res = await snap(`userId=${USER_B}&limit=1&cursor=${encodeURIComponent(first.nextCursor)}`);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(detailCode(body.error)).toBe("INVALID_CURSOR");
    expect(JSON.stringify(body)).not.toContain(USER_A);
  });

  it("SNAPSHOT_STALE maps to 409 with the typed detail code (the status lives in the transport adapter, not the contract)", async () => {
    const first = await (await snap(`userId=${USER_A}&limit=1`)).json();
    await repos.studySessions.createStudySession(USER_A, input()); // the stream moves
    const res = await snap(`userId=${USER_A}&limit=1&cursor=${encodeURIComponent(first.nextCursor)}`);
    expect(res.status).toBe(409);
    expect(detailCode((await res.json()).error)).toBe("SNAPSHOT_STALE");
    expect((await snap(`userId=${USER_A}&limit=1`)).status).toBe(200); // a restart is served
  });

  it("is not registered where there is no durable source capability (in-memory repositories)", async () => {
    const memApp = createProgressApp({
      config: { port: 0, environment: "test", serviceName: "kpss-progress-w4a-mem", serviceAuthCallersJson: REGISTRY, serviceSecret: LEGACY },
      repositories: createInMemoryProgressRepositories(),
    });
    try {
      const { port } = await memApp.server.listen(0);
      const res = await fetch(`http://127.0.0.1:${port}/v1/internal/progress/study-sessions/snapshot?userId=${USER_A}`, { headers: svc() });
      expect(res.status).toBe(404);
    } finally {
      await memApp.close();
    }
  });

  it("leaks no secret and no business identifier into responses or RED telemetry labels", async () => {
    await snap(`userId=${USER_A}&limit=1`);
    await snap(`userId=${USER_B}`, {});
    const exposed = JSON.stringify(metrics.getSnapshot());
    for (const forbidden of [USER_A, USER_B, CRED, OTHER_CRED, LEGACY, TOKEN_A]) expect(exposed).not.toContain(forbidden);
    const denied = await (await snap(`userId=${USER_A}`, { "x-service-auth": LEGACY })).text();
    for (const secret of [CRED, OTHER_CRED, LEGACY]) expect(denied).not.toContain(secret);
  });

  it("the end-user mutation routes stamp the request lineage on the changed events (create → update → delete share the caller's correlation id)", async () => {
    const corr = "w4a-http-corr-1";
    const headers = { Authorization: `Bearer ${TOKEN_A}`, "Content-Type": "application/json", [HEADER_CORRELATION_ID]: corr };
    const created = await (await fetch(`${base}/v1/study-sessions`, { method: "POST", headers, body: JSON.stringify({ subjectId: SUBJECT, topicId: TOPIC, questionCount: 4, correct: 4, wrong: 0, blank: 0, date: "2026-04-01" }) })).json();
    const sid = created.summary.id;
    const put = await fetch(`${base}/v1/study-sessions/${sid}`, { method: "PUT", headers, body: JSON.stringify({ subjectId: SUBJECT, topicId: TOPIC, questionCount: 5, correct: 5, wrong: 0, blank: 0 }) });
    expect(put.status).toBe(200);
    const del = await fetch(`${base}/v1/study-sessions/${sid}`, { method: "DELETE", headers });
    expect(del.status).toBe(200);
    const events = (await changedEvents(USER_A)).filter((e) => e.payload.studySessionId === sid);
    expect(events.map((e) => e.payload.deleted)).toEqual([false, false, true]);
    expect(new Set(events.map((e) => e.correlationId))).toEqual(new Set([corr]));
    const seqs = events.map((e) => e.aggregateVersion);
    expect(seqs[1]).toBe(seqs[0] + 1);
    expect(seqs[2]).toBe(seqs[1] + 1);
  });
});

// ---------------------------------------------------------------------------------------------------------
// LIVE PostgreSQL — REAL concurrency (the embedded single-connection engine cannot prove these)
// ---------------------------------------------------------------------------------------------------------
describe.runIf(LIVE)("W4-A — live PostgreSQL: concurrency, REPEATABLE READ snapshot consistency", () => {
  let pool: postgres.Sql;
  let poolRepos: ProgressRepositories;

  beforeAll(() => {
    pool = postgres(LIVE_URL!, { max: 24, connect_timeout: 5 });
    poolRepos = createPostgresProgressRepositories(pool);
  });
  afterAll(async () => {
    await pool?.end({ timeout: 2 });
  });

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  function randomInput(rnd: () => number): CreateStudySessionRequest {
    const questionCount = 1 + Math.floor(rnd() * 8);
    const correct = Math.floor(rnd() * (questionCount + 1));
    const wrong = Math.floor(rnd() * (questionCount - correct + 1));
    return input({
      questionCount,
      correct,
      wrong,
      blank: questionCount - correct - wrong,
      date: `2026-0${1 + Math.floor(rnd() * 9)}-1${Math.floor(rnd() * 9)}`,
      topicId: rnd() < 0.5 ? TOPIC : TOPIC_2,
    });
  }

  async function mutatorOp(u: string, known: string[], rnd: () => number): Promise<void> {
    const r = rnd();
    try {
      if (r < 0.35 || known.length === 0) {
        const created = await poolRepos.studySessions.createStudySession(u, randomInput(rnd));
        known.push(created.summary.id);
      } else if (r < 0.65) {
        const id = known[Math.floor(rnd() * known.length)];
        await poolRepos.studySessions.updateStudySession(u, { id, subjectId: SUBJECT, topicId: rnd() < 0.5 ? TOPIC : TOPIC_2, questionCount: 4, correct: 2, wrong: 1, blank: 1, durationMin: Math.floor(rnd() * 90) });
      } else if (r < 0.85) {
        const id = known[Math.floor(rnd() * known.length)];
        await poolRepos.studySessions.deleteStudySession(u, id);
      } else {
        const exported = await poolRepos.backup.exportBackup(u);
        const sessions = exported.studySessions.map((s) => (rnd() < 0.3 ? { ...s, questionCount: 6, correct: 6, wrong: 0, blank: 0 } : s)).filter(() => rnd() > 0.15);
        if (rnd() < 0.5) sessions.push(dto(u, { id: randomUUID() }));
        await poolRepos.backup.importBackup(u, { studySessions: sessions });
        for (const s of sessions) if (!known.includes(s.id)) known.push(s.id);
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      // the ONLY tolerated failure is a race on a session another worker already deleted
      if (code !== "NOT_FOUND") throw e;
    }
  }

  function prng(seed: number): () => number {
    let s = seed >>> 0 || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  }

  it("A. many concurrent mutations for ONE learner commit a CONTIGUOUS sequence 1..N (create / update / delete / import mixed — no deadlock)", async () => {
    const u = learner();
    const known: string[] = [];
    const rnd = prng(101);
    await Promise.all(Array.from({ length: 12 }, async (_, w) => {
      for (let i = 0; i < 12; i++) await mutatorOp(u, known, rnd);
      void w;
    }));
    const events = await changedEvents(u, pool);
    const seqs = events.map((e) => e.aggregateVersion);
    console.info(`[W4-A live A] committed events=${seqs.length} contiguous=1..${seqs.length} counter=${await streamSeq(u, pool)}`);
    expect(seqs.length).toBeGreaterThan(40);
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1));
    expect(await streamSeq(u, pool)).toBe(seqs.length);
    // the log reproduces the authoritative state
    expect(reduce(u, { streamSequence: 0, items: [] }, shuffled(events, 3)).state()).toEqual(await authoritative(u, pool));
  }, 120_000);

  it("B. deliberate rollbacks (updates/deletes of missing sessions after the sequence was allocated) leave NO committed hole", async () => {
    const u = learner();
    const tasks: Array<Promise<unknown>> = [];
    for (let i = 0; i < 20; i++) tasks.push(poolRepos.studySessions.createStudySession(u, input()));
    for (let i = 0; i < 20; i++) {
      tasks.push(poolRepos.studySessions.updateStudySession(u, { id: randomUUID(), subjectId: SUBJECT, topicId: TOPIC, questionCount: 1, correct: 1, wrong: 0, blank: 0 }).catch((e) => ({ rolledBack: e.code })));
      tasks.push(poolRepos.studySessions.deleteStudySession(u, randomUUID()).catch((e) => ({ rolledBack: e.code })));
    }
    const settled = await Promise.all(tasks);
    expect(settled.filter((s) => (s as { rolledBack?: string })?.rolledBack === "NOT_FOUND")).toHaveLength(40);
    const seqs = (await changedEvents(u, pool)).map((e) => e.aggregateVersion);
    expect(seqs).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(await streamSeq(u, pool)).toBe(20);
  }, 120_000);

  it("C. different learners do NOT serialize behind one lock, while one learner's writers DO serialize on that learner's stream row", async () => {
    const a = learner();
    const b = learner();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const lockedPromise = new Promise<void>((r) => (locked = r));
    const holder = pool.begin(async (tx) => {
      await lockStudySessionStream(tx, a); // A's stream row is held …
      locked();
      await gate;
    });
    await lockedPromise;

    // … learner B is unaffected (a global lock/sequence would block here)
    const t0 = Date.now();
    await poolRepos.studySessions.createStudySession(b, input());
    expect(Date.now() - t0).toBeLessThan(5_000);

    // … learner A's own writer waits for the row
    let aDone = false;
    const aCreate = poolRepos.studySessions.createStudySession(a, input()).then(() => {
      aDone = true;
    });
    await sleep(500);
    expect(aDone).toBe(false);
    release();
    await holder;
    await aCreate;
    expect(aDone).toBe(true);
    expect((await changedEvents(a, pool)).map((e) => e.aggregateVersion)).toEqual([1]);
    expect((await changedEvents(b, pool)).map((e) => e.aggregateVersion)).toEqual([1]);
  }, 60_000);

  async function racingSnapshots(
    readSnapshot: (u: string) => Promise<{ streamSequence: number; items: StudySessionProjectionState[] } | null>,
    opts: { mutators: number; opsEach: number; target: number; seed: number },
  ) {
    const u = learner();
    const known: string[] = [];
    const rnd = prng(opts.seed);
    let running = opts.mutators;
    const taken: Array<{ streamSequence: number; items: StudySessionProjectionState[] }> = [];
    const mutators = Array.from({ length: opts.mutators }, async () => {
      try {
        for (let i = 0; i < opts.opsEach; i++) await mutatorOp(u, known, rnd);
      } finally {
        running--;
      }
    });
    const readers = Array.from({ length: 4 }, async () => {
      while ((running > 0 || taken.length < opts.target) && taken.length < opts.target * 3) {
        const s = await readSnapshot(u);
        if (s) taken.push(s);
        else await sleep(1);
      }
    });
    await Promise.all([...mutators, ...readers]);
    const events = await changedEvents(u, pool);
    const finalState = await authoritative(u, pool);
    return { u, events, finalState, taken };
  }

  it("D. snapshots racing with mutations: EVERY successful snapshot @ W equals the log prefix at W, and snapshot + tail converges to the final state", async () => {
    const { u, events, finalState, taken } = await racingSnapshots(
      async (user) => {
        const s = await snapshotAll(user, 4, poolRepos.studySessionSource!);
        return { streamSequence: s.streamSequence, items: s.items };
      },
      { mutators: 6, opsEach: 25, target: 60, seed: 7 },
    );
    expect(taken.length).toBeGreaterThanOrEqual(60);
    const bySeq = events;
    let mismatches = 0;
    for (const snapshot of taken) {
      // (1) snapshot @ W == the state implied by the log up to W
      const prefix = new LearnerStreamReducer(u);
      for (const e of bySeq.filter((x) => x.aggregateVersion <= snapshot.streamSequence)) prefix.offer(e);
      if (JSON.stringify(prefix.state()) !== JSON.stringify(snapshot.items)) mismatches++;
      // (2) snapshot @ W + the (overlapping, shuffled, duplicated) tail == the final authoritative state
      const reducer = reduce(u, snapshot, shuffled([...bySeq, ...bySeq], snapshot.streamSequence + 1));
      expect(reducer.needsResnapshot()).toBe(false);
      expect(reducer.state()).toEqual(finalState);
    }
    const distinctW = new Set(taken.map((s) => s.streamSequence)).size;
    console.info(`[W4-A live D] snapshots=${taken.length} distinctW=${distinctW} events=${events.length} prefixMismatches=${mismatches} convergedToFinalState=${taken.length}`);
    expect(mismatches).toBe(0);
    expect(distinctW, "snapshots were taken at many distinct sequences (a real race)").toBeGreaterThan(5);
  }, 240_000);

  it("E. NEGATIVE CONTROL — reading the watermark and the rows in separate READ COMMITTED statements is demonstrably WRONG under concurrent writes", async () => {
    const { u, events, taken } = await racingSnapshots(
      async (user) => {
        const w = await streamSeq(user, pool); // statement 1
        const items = await authoritative(user, pool); // statement 2 — a different snapshot
        return { streamSequence: w, items };
      },
      { mutators: 6, opsEach: 25, target: 150, seed: 13 },
    );
    let mismatches = 0;
    for (const snapshot of taken) {
      const prefix = new LearnerStreamReducer(u);
      for (const e of events.filter((x) => x.aggregateVersion <= snapshot.streamSequence)) prefix.offer(e);
      if (JSON.stringify(prefix.state()) !== JSON.stringify(snapshot.items)) mismatches++;
    }
    console.info(`[W4-A live E] NEGATIVE CONTROL split-read snapshots=${taken.length} mismatches=${mismatches}`);
    expect(mismatches, `split reads mismatched in ${mismatches}/${taken.length} snapshots`).toBeGreaterThan(0);
  }, 240_000);
});
