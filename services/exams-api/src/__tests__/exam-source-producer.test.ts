/**
 * @fileoverview W4-M — the Exams PRODUCER of `assessment.exam.changed` v1 (docs/architecture/W4M_ASSESSMENT_SOURCE.md §3).
 *
 * Proves, against the real PostgreSQL repository (embedded PGlite under `npm test`, a live PostgreSQL when
 * `TEST_EXAMS_DATABASE_URL` is set), that EVERY exams write path (createExam, updateExam, deleteExam, importBackup)
 * emits — in its OWN transaction — exactly one strictly valid event per changed exam (gapless learner stream sequence,
 * payload = the exam's complete state after the write, or a tombstone after a delete), emits NOTHING when nothing
 * changed, rolls the event, the sequence and the write back together (commit-time failure), and that legacy rows the
 * contract cannot carry degrade instead of blocking a write. Synthetic learners only.
 *
 * The expected exam states are NEVER built with the production row → state mapper (`events/exam-state.ts`): they come
 * from explicitly written fixture objects (hand-computed nets, hand-ordered subject ids), or from this file's OWN
 * raw-SQL read of the exams tables with a hand-written column → field mapping and its own timestamp formatting, so a
 * wrong field mapping in the producer fails here.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
  ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
  ASSESSMENT_EXAM_CHANGED_PRODUCER,
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  validateAssessmentExamChangedEvent,
  type AssessmentExamChangedEvent,
  type AssessmentExamLiveState,
  type AssessmentExamState,
  type AssessmentExamType,
  type CreateExamRequest,
} from "@kpss/contracts";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestExamsDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresExamsRepository } from "../adapters/postgres-exams-repository.js";
import { createExamsApp, type ExamsAppInstance } from "../app.js";
import { runExamsMigrations } from "../db/migrate.js";
import { emitExamChanges } from "../events/exam-change-emitter.js";
import { createRootExamsEventContext } from "../events/event-write-context.js";
import { readExamsStreamSequence } from "../events/exams-stream.js";

let db: TestPostgresInstance;
let repo: PostgresExamsRepository;

beforeAll(async () => {
  db = await createTestExamsDatabase();
  repo = new PostgresExamsRepository(db.sql);
});

afterAll(async () => {
  await db?.close();
});

function parseEnvelope<T>(raw: unknown): T {
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
}

/** Every outbox event of the learner, in stream order (the redundant source columns agree with the envelope). */
async function eventsOf(userId: string): Promise<AssessmentExamChangedEvent[]> {
  const rows = await db.sql<
    { envelope: unknown; event_type: string; aggregate_type: string; aggregate_id: string; contract_version: string }[]
  >`
    SELECT envelope, event_type, aggregate_type, aggregate_id, contract_version
    FROM domain_outbox WHERE aggregate_id = ${userId}
  `;
  const events = rows.map((r) => {
    const env = parseEnvelope<AssessmentExamChangedEvent>(r.envelope);
    expect(r.event_type).toBe(env.type);
    expect(r.aggregate_type).toBe(env.aggregateType);
    expect(r.aggregate_id).toBe(env.aggregateId);
    expect(r.contract_version).toBe(env.version);
    return env;
  });
  return events.sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

/** Assert the learner's WHOLE stream is gapless 1..N, strictly valid, keyed by the learner; the stream row equals N. */
async function expectGaplessStream(userId: string): Promise<AssessmentExamChangedEvent[]> {
  const events = await eventsOf(userId);
  events.forEach((e, i) => {
    expect(validateAssessmentExamChangedEvent(e), `event #${i + 1} strictly valid`).toBe(true);
    expect(e.aggregateVersion).toBe(i + 1);
    expect(e.type).toBe(ASSESSMENT_EXAM_CHANGED_EVENT_TYPE);
    expect(e.version).toBe("1.0.0");
    expect(e.producer).toBe(ASSESSMENT_EXAM_CHANGED_PRODUCER);
    expect(e.aggregateType).toBe(ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE);
    expect(e.aggregateId).toBe(userId);
    expect(e.payload.userId).toBe(userId);
  });
  expect(await readExamsStreamSequence(db.sql, userId)).toBe(events.length);
  return events;
}

/** The events a write emitted: everything after the stream position captured before it. */
async function emittedBy(userId: string, write: () => Promise<unknown>): Promise<AssessmentExamChangedEvent[]> {
  const before = await readExamsStreamSequence(db.sql, userId);
  await write();
  const all = await expectGaplessStream(userId);
  return all.filter((e) => e.aggregateVersion > before);
}

async function streamRow(userId: string): Promise<number> {
  const rows = await db.sql<{ last_sequence: unknown }[]>`SELECT last_sequence FROM exams_stream WHERE user_id = ${userId}::uuid`;
  return rows.length === 0 ? 0 : Number(rows[0].last_sequence);
}

async function outboxCount(userId: string): Promise<number> {
  const [row] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox WHERE aggregate_id = ${userId}`;
  return Number(row.n);
}

/**
 * The stored `created_at` as an RFC 3339 UTC string with microseconds — computed INDEPENDENTLY of the producer: from
 * the epoch microseconds (an integer) and JavaScript's own UTC formatting, not from `to_char`.
 */
async function storedCreatedAt(examId: string): Promise<string> {
  const [row] = await db.sql<{ us: string }[]>`
    SELECT (extract(epoch FROM created_at) * 1000000)::bigint::text AS us FROM exams WHERE id = ${examId}::uuid
  `;
  const us = BigInt(row.us);
  const million = BigInt(1000000);
  const ms = Number(us / BigInt(1000));
  const micro = Number(((us % million) + million) % million);
  return `${new Date(ms).toISOString().slice(0, 19)}.${String(micro).padStart(6, "0")}Z`;
}

interface RawExamRow {
  id: string;
  user_id: string;
  day: string;
  type: string;
  total_questions: number;
}
interface RawSubjectRow {
  subject_id: string;
  correct: number;
  wrong: number;
  blank: number;
  net_cents: number;
}

/** Code point comparison written here (not the contract helper): compare the arrays of code points. */
function codePointCompare(a: string, b: string): number {
  const x = Array.from(a, (c) => c.codePointAt(0) ?? 0);
  const y = Array.from(b, (c) => c.codePointAt(0) ?? 0);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

/**
 * The exam's complete live state as the database holds it NOW — an INDEPENDENT oracle: this file's own `SELECT` of the
 * raw columns (net as integer cents) and a hand-written column → field mapping.
 */
async function sourceExamState(userId: string, examId: string): Promise<AssessmentExamLiveState> {
  const exams = await db.sql<RawExamRow[]>`
    SELECT id::text AS id, user_id::text AS user_id, date::text AS day, type, total_questions
    FROM exams WHERE id = ${examId}::uuid
  `;
  expect(exams, `exam ${examId}`).toHaveLength(1);
  const e = exams[0];
  expect(e.user_id).toBe(userId);
  const subjects = await db.sql<RawSubjectRow[]>`
    SELECT subject_id, correct, wrong, blank, (net * 100)::int AS net_cents
    FROM exam_subject_results WHERE exam_id = ${examId}::uuid AND user_id = ${userId}::uuid
  `;
  return {
    userId: e.user_id,
    examId: e.id,
    deleted: false,
    date: e.day,
    createdAt: await storedCreatedAt(examId),
    type: e.type as AssessmentExamType,
    totalQuestions: Number(e.total_questions),
    subjectResults: subjects
      .map((s) => ({
        subjectId: s.subject_id,
        correct: Number(s.correct),
        wrong: Number(s.wrong),
        blank: Number(s.blank),
        net: Number(s.net_cents) / 100,
      }))
      .sort((a, b) => codePointCompare(a.subjectId, b.subjectId)),
  };
}

/**
 * §R10 / §M9.3 — replay the learner's WHOLE stream (last event per exam, tombstones removed) and compare it with the
 * snapshot at the same watermark: the exam ids and every live state must agree exactly.
 */
async function expectSnapshotEqualsReplay(userId: string): Promise<void> {
  const events = await expectGaplessStream(userId);
  const replayed = new Map<string, AssessmentExamState>();
  for (const e of events) replayed.set(e.payload.examId, e.payload);
  const live = [...replayed.values()].filter((st): st is AssessmentExamLiveState => !st.deleted);
  const snapshot = await repo.getExamSnapshot({ userId, limit: 100 });
  expect(snapshot.streamSequence).toBe(events.length);
  expect(snapshot.nextCursor).toBeNull();
  const byId = (a: { examId: string }, b: { examId: string }) => (a.examId < b.examId ? -1 : a.examId > b.examId ? 1 : 0);
  expect([...snapshot.exams].sort(byId)).toEqual([...live].sort(byId));
}

function exam(overrides: Partial<CreateExamRequest> = {}): CreateExamRequest {
  return {
    date: "2026-08-10",
    name: "Deneme",
    publisher: "Yayınevi",
    type: "genel_deneme",
    durationMin: 130,
    totalQuestions: 120,
    note: "özel not",
    subjectResults: [{ subjectId: "turkce", correct: 10, wrong: 4, blank: 1 }],
    topicResults: [{ topicId: "konu-1", correctCount: 3, wrongCount: 1, blankCount: 0 }],
    ...overrides,
  };
}

describe("W4-M producer — schema", () => {
  it("the Exams DB holds exactly its three business tables plus the delivery-only outbox and the learner stream", async () => {
    const tables = await db.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    expect(tables.map((t) => t.table_name).sort()).toEqual([
      "domain_outbox",
      "exam_subject_results",
      "exam_topic_results",
      "exams",
      "exams_stream",
    ]);
  });

  it("the outbox envelope bound is the shared 262 144 bytes", async () => {
    const [row] = await db.sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'chk_domain_outbox_envelope_size'
    `;
    expect(row.def).toContain("262144");
  });

  it("the migration is idempotent (re-running it keeps every row, sequence and constraint)", async () => {
    const userId = randomUUID();
    await repo.createExam(userId, exam());
    const before = await eventsOf(userId);
    await runExamsMigrations(db.sql);
    expect(await eventsOf(userId)).toEqual(before);
    expect(await readExamsStreamSequence(db.sql, userId)).toBe(1);
    await expect(db.sql`INSERT INTO exams_stream (user_id, last_sequence) VALUES (${randomUUID()}::uuid, -1)`).rejects.toThrow();
  });
});

describe("W4-M producer — createExam", () => {
  it("emits ONE live event carrying exactly the contract fields (hand-written expectation; no free text, no topics)", async () => {
    const userId = randomUUID();
    let examId = "";
    const events = await emittedBy(userId, async () => {
      examId = (
        await repo.createExam(
          userId,
          exam({
            date: "2026-08-12",
            type: "gy_brans",
            totalQuestions: 60,
            subjectResults: [
              // deliberately NOT in code point order
              { subjectId: "𝔸stral", correct: 1, wrong: 1, blank: 0 },
              { subjectId: "türkçe", correct: 20, wrong: 6, blank: 4 },
              { subjectId: "matematik", correct: 10, wrong: 3, blank: 2 },
              { subjectId: "ﬀ-ligature", correct: 0, wrong: 4, blank: 0 },
              { subjectId: "Tarih", correct: 7, wrong: 0, blank: 3 },
            ],
          }),
        )
      ).id;
    });
    expect(events).toHaveLength(1);
    expect(events[0].aggregateVersion).toBe(1);
    // Code point order: 'T' (U+0054) < 'm' (U+006D) < 't' (U+0074) < U+FB00 < U+1D538 — NOT UTF-16 order,
    // which would put the astral id (lead surrogate U+D835) before U+FB00.
    const expected: AssessmentExamLiveState = {
      userId,
      examId,
      deleted: false,
      date: "2026-08-12",
      createdAt: await storedCreatedAt(examId),
      type: "gy_brans",
      totalQuestions: 60,
      subjectResults: [
        { subjectId: "Tarih", correct: 7, wrong: 0, blank: 3, net: 7 },
        { subjectId: "matematik", correct: 10, wrong: 3, blank: 2, net: 9.25 },
        { subjectId: "türkçe", correct: 20, wrong: 6, blank: 4, net: 18.5 },
        { subjectId: "ﬀ-ligature", correct: 0, wrong: 4, blank: 0, net: -1 },
        { subjectId: "𝔸stral", correct: 1, wrong: 1, blank: 0, net: 0.75 },
      ],
    };
    expect(events[0].payload).toEqual(expected);
    expect(Object.keys(events[0].payload).sort()).toEqual(
      ["createdAt", "date", "deleted", "examId", "subjectResults", "totalQuestions", "type", "userId"],
    );
    const wire = JSON.stringify(events[0]);
    for (const leaked of ["Deneme", "Yayınevi", "özel not", "konu-1", "130"]) expect(wire).not.toContain(leaked);
    expect(events[0].payload).toEqual(await sourceExamState(userId, examId));
  });

  it("createdAt keeps the stored microseconds and the UTC 'Z' form", async () => {
    const userId = randomUUID();
    const { id } = await repo.createExam(userId, exam());
    await db.sql`UPDATE exams SET created_at = '2026-03-04 05:06:07.123456+03' WHERE id = ${id}::uuid`;
    const [event] = await emittedBy(userId, () => repo.updateExam(userId, id, exam({ date: "2026-08-10" })));
    expect((event.payload as AssessmentExamLiveState).createdAt).toBe("2026-03-04T02:06:07.123456Z");
  });
});

describe("W4-M producer — updateExam", () => {
  it("emits ONE event with the exam's complete new state (subject results replaced)", async () => {
    const userId = randomUUID();
    const { id } = await repo.createExam(userId, exam());
    const events = await emittedBy(userId, () =>
      repo.updateExam(
        userId,
        id,
        exam({
          date: "2026-09-01",
          type: "konu_denemesi",
          totalQuestions: 30,
          subjectResults: [
            { subjectId: "cografya", correct: 12, wrong: 2, blank: 1 },
            { subjectId: "anayasa", correct: 5, wrong: 5, blank: 0 },
          ],
        }),
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].aggregateVersion).toBe(2);
    expect(events[0].payload).toEqual({
      userId,
      examId: id,
      deleted: false,
      date: "2026-09-01",
      createdAt: await storedCreatedAt(id),
      type: "konu_denemesi",
      totalQuestions: 30,
      subjectResults: [
        { subjectId: "anayasa", correct: 5, wrong: 5, blank: 0, net: 3.75 },
        { subjectId: "cografya", correct: 12, wrong: 2, blank: 1, net: 11.5 },
      ],
    });
  });

  it("an unknown exam or another learner's exam changes nothing and emits nothing", async () => {
    const userId = randomUUID();
    const other = randomUUID();
    const { id } = await repo.createExam(other, exam());
    const events = await emittedBy(userId, async () => {
      expect(await repo.updateExam(userId, randomUUID(), exam())).toBe(false);
      expect(await repo.updateExam(userId, id, exam())).toBe(false);
    });
    expect(events).toEqual([]);
    expect(await streamRow(userId)).toBe(0);
    expect(await readExamsStreamSequence(db.sql, other)).toBe(1);
  });
});

describe("W4-M producer — deleteExam", () => {
  it("emits exactly the tombstone { userId, examId, deleted: true }", async () => {
    const userId = randomUUID();
    const { id } = await repo.createExam(userId, exam());
    const events = await emittedBy(userId, () => repo.deleteExam(userId, id));
    expect(events).toHaveLength(1);
    expect(events[0].aggregateVersion).toBe(2);
    expect(events[0].payload).toEqual({ userId, examId: id, deleted: true });
    expect(Object.keys(events[0].payload).sort()).toEqual(["deleted", "examId", "userId"]);
  });

  it("deleting an unknown exam, another learner's exam or the same exam twice emits nothing", async () => {
    const userId = randomUUID();
    const other = randomUUID();
    const { id } = await repo.createExam(userId, exam());
    const { id: otherId } = await repo.createExam(other, exam());
    await repo.deleteExam(userId, id);
    const events = await emittedBy(userId, async () => {
      expect(await repo.deleteExam(userId, id)).toBe(false);
      expect(await repo.deleteExam(userId, randomUUID())).toBe(false);
      expect(await repo.deleteExam(userId, otherId)).toBe(false);
    });
    expect(events).toEqual([]);
    expect(await readExamsStreamSequence(db.sql, userId)).toBe(2);
    expect(await readExamsStreamSequence(db.sql, other)).toBe(1);
  });
});

describe("W4-M producer — importBackup", () => {
  it("one live event per exam actually inserted and one tombstone per previous exam the restore removed", async () => {
    const userId = randomUUID();
    const kept = await repo.createExam(userId, exam({ date: "2026-05-01" }));
    const dropped = await repo.createExam(userId, exam({ date: "2026-05-02" }));
    const fresh = randomUUID();
    const s1 = randomUUID();
    const s2 = randomUUID();
    const s3 = randomUUID();
    const events = await emittedBy(userId, () =>
      repo.importBackup(userId, {
        exams: [
          {
            id: fresh,
            date: "2026-04-01",
            name: "Yeni",
            publisher: null,
            type: "gk_brans",
            durationMin: null,
            totalQuestions: 60,
            note: null,
            createdAt: "2026-04-01T10:00:00.250Z",
          },
          {
            id: kept.id,
            date: "2026-06-15",
            name: "Tekrar",
            publisher: null,
            type: "genel_deneme",
            durationMin: null,
            totalQuestions: 120,
            note: null,
            createdAt: "2026-06-15T08:30:00Z",
          },
        ],
        examSubjectResults: [
          { id: s1, examId: fresh, subjectId: "tarih", correct: 22, wrong: 6, blank: 2 },
          { id: s2, examId: fresh, subjectId: "cografya", correct: 15, wrong: 1, blank: 2 },
          { id: s3, examId: kept.id, subjectId: "turkce", correct: 30, wrong: 8, blank: 2 },
        ],
        examTopicResults: [],
      }),
    );
    // tombstone first, then the live states in ascending (date, createdAt, examId)
    expect(events.map((e) => e.aggregateVersion)).toEqual([3, 4, 5]);
    expect(events.map((e) => e.payload)).toEqual([
      { userId, examId: dropped.id, deleted: true },
      {
        userId,
        examId: fresh,
        deleted: false,
        date: "2026-04-01",
        createdAt: "2026-04-01T10:00:00.250000Z",
        type: "gk_brans",
        totalQuestions: 60,
        subjectResults: [
          { subjectId: "cografya", correct: 15, wrong: 1, blank: 2, net: 14.75 },
          { subjectId: "tarih", correct: 22, wrong: 6, blank: 2, net: 20.5 },
        ],
      },
      {
        userId,
        examId: kept.id,
        deleted: false,
        date: "2026-06-15",
        createdAt: "2026-06-15T08:30:00.000000Z",
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [{ subjectId: "turkce", correct: 30, wrong: 8, blank: 2, net: 28 }],
      },
    ] satisfies AssessmentExamState[]);
  });

  it("an empty backup into an empty slice emits nothing and creates no stream row", async () => {
    const userId = randomUUID();
    const events = await emittedBy(userId, () => repo.importBackup(userId, { exams: [], examSubjectResults: [], examTopicResults: [] }));
    expect(events).toEqual([]);
    expect(await streamRow(userId)).toBe(0);
  });

  it("a refused restore (a subject result pointing at an unknown exam) rolls back: no event, no sequence, old exams kept", async () => {
    const userId = randomUUID();
    const { id } = await repo.createExam(userId, exam());
    const events = await emittedBy(userId, async () => {
      await expect(
        repo.importBackup(userId, {
          exams: [],
          examSubjectResults: [{ id: randomUUID(), examId: randomUUID(), subjectId: "tarih", correct: 1, wrong: 0, blank: 0 }],
          examTopicResults: [],
        }),
      ).rejects.toThrow();
    });
    expect(events).toEqual([]);
    expect(await readExamsStreamSequence(db.sql, userId)).toBe(1);
    expect(await repo.getExamById(userId, id)).not.toBeNull();
  });

  it("an imported exam with more than 64 subject results carries its first 64 in code point order", async () => {
    const userId = randomUUID();
    const examId = randomUUID();
    const ids = Array.from({ length: 70 }, (_, i) => `s${String(i).padStart(2, "0")}`);
    const [event] = await emittedBy(userId, () =>
      repo.importBackup(userId, {
        exams: [{ id: examId, date: "2026-02-02", name: "Büyük", publisher: null, type: "genel_deneme", durationMin: null, totalQuestions: 500, note: null }],
        examSubjectResults: [...ids].reverse().map((subjectId) => ({ id: randomUUID(), examId, subjectId, correct: 1, wrong: 0, blank: 0 })),
        examTopicResults: [],
      }),
    );
    const payload = event.payload as AssessmentExamLiveState;
    expect(payload.subjectResults.map((s) => s.subjectId)).toEqual(ids.slice(0, 64));
    const [{ n }] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM exam_subject_results WHERE exam_id = ${examId}::uuid`;
    expect(Number(n)).toBe(70); // the owner's rows are untouched
  });
});

describe("W4-M producer — importBackup tombstones every exam its delete removed (§6 D1)", () => {
  /**
   * A createExam that commits WHILE the import runs (after the import began, before its `DELETE FROM exams`) must not
   * vanish without a tombstone. PGlite is ONE connection, so the concurrent commit is simulated deterministically: a
   * statement-level trigger on the import's child-row delete inserts exam Y for the learner — exactly the state a
   * concurrent create leaves behind under READ COMMITTED (a row that did not exist when the import started). The
   * tombstone set must come from the delete that actually removed the rows, not from an earlier read.
   */
  it("an exam that appears between the import's first statement and its exams delete is tombstoned", async () => {
    const userId = randomUUID();
    const old = await repo.createExam(userId, exam({ date: "2026-05-01" }));
    const y = randomUUID();
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4m_test_concurrent_create() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        -- fire ONCE per transaction (the exams delete's CASCADE re-fires this statement trigger)
        IF coalesce(current_setting('w4m.concurrent_create_fired', true), '') = '' THEN
          PERFORM set_config('w4m.concurrent_create_fired', 'yes', true);
          INSERT INTO exams (id, user_id, date, name, type, total_questions)
          VALUES ('${y}'::uuid, '${userId}'::uuid, DATE '2026-05-03', 'concurrent', 'genel_deneme', 40);
        END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4m_test_concurrent_create ON exam_subject_results`);
    await db.sql.unsafe(`
      CREATE TRIGGER w4m_test_concurrent_create BEFORE DELETE ON exam_subject_results
      FOR EACH STATEMENT EXECUTE FUNCTION w4m_test_concurrent_create()
    `);
    let events: AssessmentExamChangedEvent[];
    try {
      events = await emittedBy(userId, () => repo.importBackup(userId, { exams: [], examSubjectResults: [], examTopicResults: [] }));
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4m_test_concurrent_create ON exam_subject_results`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4m_test_concurrent_create()`);
    }
    const expected = [
      { userId, examId: old.id, deleted: true },
      { userId, examId: y, deleted: true },
    ].sort((a, b) => (a.examId < b.examId ? -1 : 1));
    expect(events.map((e) => e.payload)).toEqual(expected);
    expect(events.map((e) => e.aggregateVersion)).toEqual([2, 3]);
    expect((await repo.listExams(userId)).totalCount).toBe(0);
    await expectSnapshotEqualsReplay(userId);
  });

  it("a createExam that commits on another connection during the import is tombstoned by it (live PostgreSQL only)", async () => {
    if (db.engine !== "live-pg") {
      console.info("[w4m-producer] concurrent-import proof skipped: needs TEST_EXAMS_DATABASE_URL (a real PostgreSQL)");
      return;
    }
    const userId = randomUUID();
    const old = await repo.createExam(userId, exam({ date: "2026-05-01" }));
    // pause the import inside its transaction, after it started and before its exams delete
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4m_test_pause_import() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM exams WHERE user_id = '${userId}'::uuid AND name = 'w4m-pause-marker') THEN
          PERFORM pg_sleep(1.5);
        END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4m_test_pause_import ON exam_subject_results`);
    await db.sql.unsafe(`
      CREATE TRIGGER w4m_test_pause_import BEFORE DELETE ON exam_subject_results
      FOR EACH STATEMENT EXECUTE FUNCTION w4m_test_pause_import()
    `);
    try {
      await repo.createExam(userId, exam({ name: "w4m-pause-marker", date: "2026-05-02" }));
      const importing = repo.importBackup(userId, { exams: [], examSubjectResults: [], examTopicResults: [] });
      await new Promise((r) => setTimeout(r, 400));
      const y = await repo.createExam(userId, exam({ name: "concurrent", date: "2026-05-03" }));
      await importing;
      const events = await expectGaplessStream(userId);
      const last = new Map<string, AssessmentExamState>();
      for (const e of events) last.set(e.payload.examId, e.payload);
      expect(last.get(y.id)).toEqual({ userId, examId: y.id, deleted: true });
      expect(last.get(old.id)).toEqual({ userId, examId: old.id, deleted: true });
      await expectSnapshotEqualsReplay(userId);
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4m_test_pause_import ON exam_subject_results`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4m_test_pause_import()`);
    }
  });
});

describe("W4-M producer — an exam that becomes unrepresentable leaves the wire as a tombstone (§6 D2)", () => {
  // The repository is called directly (no route validation): stored forms PostgreSQL accepts for `created_at` that the
  // contract cannot carry. The import route refuses them since §6 D3; legacy rows may still hold them.
  const unrepresentableCreatedAt = ["infinity", "0001-01-01 00:00:00+00 BC", "12000-01-01T00:00:00Z", "9999-12-31T23:59:59-05:00"];

  for (const createdAt of unrepresentableCreatedAt) {
    it(`re-importing a live exam under the same id with createdAt ${JSON.stringify(createdAt)} emits its tombstone`, async () => {
      const userId = randomUUID();
      const x = await repo.createExam(userId, exam({ date: "2026-07-01" }));
      const events = await emittedBy(userId, () =>
        repo.importBackup(userId, {
          exams: [
            { id: x.id, date: "2026-07-01", name: "Tekrar", publisher: null, type: "genel_deneme", durationMin: null, totalQuestions: 120, note: null, createdAt },
          ],
          examSubjectResults: [],
          examTopicResults: [],
        }),
      );
      expect(events.map((e) => e.aggregateVersion)).toEqual([2]);
      expect(events.map((e) => e.payload)).toEqual([{ userId, examId: x.id, deleted: true }]);
      // the owner row is kept as imported (never modified); only the wire degrades
      const [{ n }] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM exams WHERE id = ${x.id}::uuid`;
      expect(Number(n)).toBe(1);
      await expectSnapshotEqualsReplay(userId);
    });
  }

  it("a mixed restore orders the tombstones (deleted + unrepresentable) by examId before the live states", async () => {
    const userId = randomUUID();
    const a = await repo.createExam(userId, exam({ date: "2026-07-01" }));
    const b = await repo.createExam(userId, exam({ date: "2026-07-02" }));
    const fresh = randomUUID();
    const events = await emittedBy(userId, () =>
      repo.importBackup(userId, {
        exams: [
          { id: a.id, date: "2026-07-01", name: "A", publisher: null, type: "genel_deneme", durationMin: null, totalQuestions: 10, note: null, createdAt: "infinity" },
          { id: fresh, date: "2026-07-03", name: "F", publisher: null, type: "gy_brans", durationMin: null, totalQuestions: 10, note: null, createdAt: "2026-07-03T09:00:00Z" },
        ],
        examSubjectResults: [],
        examTopicResults: [],
      }),
    );
    const tombs = [a.id, b.id].sort().map((examId) => ({ userId, examId, deleted: true as const }));
    expect(events.map((e) => e.payload)).toEqual([
      ...tombs,
      { userId, examId: fresh, deleted: false, date: "2026-07-03", createdAt: "2026-07-03T09:00:00.000000Z", type: "gy_brans", totalQuestions: 10, subjectResults: [] },
    ] satisfies AssessmentExamState[]);
    expect(events.map((e) => e.aggregateVersion)).toEqual([3, 4, 5]);
    await expectSnapshotEqualsReplay(userId);
  });
});

describe("W4-M producer — atomicity (the event, the sequence and the write commit or roll back together)", () => {
  /**
   * A failure AFTER the event was emitted — at COMMIT, from a DEFERRED constraint trigger on `exams` — must take the
   * already-inserted outbox row down with the write. It could only survive if the event had been written outside the
   * write transaction (another connection / an autocommit statement).
   */
  async function withCommitTimeFailure(run: () => Promise<void>): Promise<void> {
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4m_test_fail_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (TG_OP = 'DELETE' AND OLD.name = 'w4m-fail-at-commit') OR (TG_OP <> 'DELETE' AND NEW.name = 'w4m-fail-at-commit') THEN
          RAISE EXCEPTION 'w4m-fail-at-commit: injected commit-time failure';
        END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4m_test_fail_at_commit ON exams`);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w4m_test_fail_at_commit AFTER INSERT OR UPDATE OR DELETE ON exams
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w4m_test_fail_at_commit()
    `);
    try {
      await run();
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4m_test_fail_at_commit ON exams`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4m_test_fail_at_commit()`);
    }
  }

  it("createExam: a commit-time failure leaves no outbox row, no exam and no consumed sequence", async () => {
    const userId = randomUUID();
    await withCommitTimeFailure(async () => {
      await expect(repo.createExam(userId, exam({ name: "w4m-fail-at-commit" }))).rejects.toThrow(/w4m-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(0);
    expect(await streamRow(userId)).toBe(0);
    expect((await repo.listExams(userId)).totalCount).toBe(0);
    // the same write without the injected failure commits the exam AND its event together
    const ok = await emittedBy(userId, () => repo.createExam(userId, exam({ name: "w4m-commits" })));
    expect(ok.map((e) => e.aggregateVersion)).toEqual([1]);
  });

  it("updateExam: a commit-time failure leaves no outbox row and the exam unchanged", async () => {
    const userId = randomUUID();
    const { id } = await repo.createExam(userId, exam({ totalQuestions: 120 }));
    await withCommitTimeFailure(async () => {
      await expect(repo.updateExam(userId, id, exam({ name: "w4m-fail-at-commit", totalQuestions: 99 }))).rejects.toThrow(/w4m-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(1);
    expect(await readExamsStreamSequence(db.sql, userId)).toBe(1);
    expect((await repo.getExamById(userId, id))?.totalQuestions).toBe(120);
  });

  it("deleteExam: a commit-time failure leaves no tombstone and the exam in place", async () => {
    const userId = randomUUID();
    const { id } = await repo.createExam(userId, exam({ name: "w4m-fail-at-commit" }));
    await withCommitTimeFailure(async () => {
      await expect(repo.deleteExam(userId, id)).rejects.toThrow(/w4m-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(1);
    expect(await readExamsStreamSequence(db.sql, userId)).toBe(1);
    expect(await repo.getExamById(userId, id)).not.toBeNull();
  });

  it("importBackup: a commit-time failure leaves no event at all (neither tombstones nor live states)", async () => {
    const userId = randomUUID();
    const { id } = await repo.createExam(userId, exam());
    await withCommitTimeFailure(async () => {
      await expect(
        repo.importBackup(userId, {
          exams: [
            { id: randomUUID(), date: "2026-01-01", name: "ok", publisher: null, type: "genel_deneme", durationMin: null, totalQuestions: 10, note: null },
            { id: randomUUID(), date: "2026-01-02", name: "w4m-fail-at-commit", publisher: null, type: "genel_deneme", durationMin: null, totalQuestions: 10, note: null },
          ],
          examSubjectResults: [],
          examTopicResults: [],
        }),
      ).rejects.toThrow(/w4m-fail-at-commit/);
    });
    expect(await outboxCount(userId)).toBe(1);
    expect(await readExamsStreamSequence(db.sql, userId)).toBe(1);
    expect(await repo.getExamById(userId, id)).not.toBeNull();
  });

  it("an emitted event is invisible to another connection until the write commits (live PostgreSQL only)", async () => {
    if (db.engine !== "live-pg") {
      // PGlite is ONE embedded connection: no second session exists that could observe an uncommitted row. The four
      // commit-time-failure tests above carry the same-transaction proof.
      console.info("[w4m-producer] uncommitted-visibility proof skipped: needs TEST_EXAMS_DATABASE_URL (a real PostgreSQL)");
      return;
    }
    const userId = randomUUID();
    await db.sql.unsafe(`
      CREATE OR REPLACE FUNCTION w4m_test_sleep_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.name = 'w4m-sleep-at-commit' THEN PERFORM pg_sleep(1.5); END IF;
        RETURN NULL;
      END $$
    `);
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4m_test_sleep_at_commit ON exams`);
    await db.sql.unsafe(`
      CREATE CONSTRAINT TRIGGER w4m_test_sleep_at_commit AFTER INSERT ON exams
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w4m_test_sleep_at_commit()
    `);
    try {
      const write = repo.createExam(userId, exam({ name: "w4m-sleep-at-commit" }));
      await new Promise((r) => setTimeout(r, 500));
      expect(await outboxCount(userId)).toBe(0);
      await write;
      expect(await outboxCount(userId)).toBe(1);
    } finally {
      await db.sql.unsafe(`DROP TRIGGER IF EXISTS w4m_test_sleep_at_commit ON exams`);
      await db.sql.unsafe(`DROP FUNCTION IF EXISTS w4m_test_sleep_at_commit()`);
    }
  });
});

describe("W4-M producer — legacy rows degrade instead of blocking (lesson (a))", () => {
  async function insertLegacyExam(userId: string, cols: { date?: string; createdAt?: string; type?: string }): Promise<string> {
    const [row] = await db.sql<{ id: string }[]>`
      INSERT INTO exams (user_id, date, name, type, total_questions, created_at)
      VALUES (${userId}::uuid, ${cols.date ?? "2026-01-15"}::text::date, 'legacy', ${cols.type ?? "genel_deneme"}, 40,
              ${cols.createdAt ?? "2026-01-15 09:00:00+00"}::text::timestamptz)
      RETURNING id::text AS id
    `;
    return row.id;
  }

  it("an empty subject id is left out; stored nets reach the wire exactly (no float arithmetic)", async () => {
    const userId = randomUUID();
    const examId = await insertLegacyExam(userId, {});
    const subjects: Array<[string, number, number, number, string]> = [
      ["", 5, 0, 0, "5.00"],
      ["a-low", 0, 0, 0, "0.29"],
      ["b-neg", 0, 1, 0, "-0.25"],
      ["c-max", 32767, 0, 0, "999.99"],
      ["d-min", 0, 32767, 0, "-999.99"],
    ];
    for (const [subjectId, correct, wrong, blank, net] of subjects) {
      await db.sql`
        INSERT INTO exam_subject_results (user_id, exam_id, subject_id, correct, wrong, blank, net)
        VALUES (${userId}::uuid, ${examId}::uuid, ${subjectId}, ${correct}, ${wrong}, ${blank}, ${net}::numeric)
      `;
    }
    const [event] = await db.sql.begin((tx) =>
      emitExamChanges(tx, { userId, upsertedExamIds: [examId], context: createRootExamsEventContext() }),
    );
    expect(validateAssessmentExamChangedEvent(event)).toBe(true);
    expect((event.payload as AssessmentExamLiveState).subjectResults).toEqual([
      { subjectId: "a-low", correct: 0, wrong: 0, blank: 0, net: 0.29 },
      { subjectId: "b-neg", correct: 0, wrong: 1, blank: 0, net: -0.25 },
      { subjectId: "c-max", correct: 32767, wrong: 0, blank: 0, net: 999.99 },
      { subjectId: "d-min", correct: 0, wrong: 32767, blank: 0, net: -999.99 },
    ]);
  });

  it("a legacy exam with more than 64 subject results no longer blocks a write: the event carries the first 64", async () => {
    const userId = randomUUID();
    const { id } = await repo.createExam(userId, exam({ subjectResults: [{ subjectId: "z-route", correct: 1, wrong: 0, blank: 0 }] }));
    for (let i = 0; i < 70; i++) {
      await db.sql`
        INSERT INTO exam_subject_results (user_id, exam_id, subject_id, correct, wrong, blank, net)
        VALUES (${userId}::uuid, ${id}::uuid, ${`legacy-${String(i).padStart(2, "0")}`}, 0, 0, 0, 0)
      `;
    }
    // updateExam rewrites subject results, so prove the degradation through the emitter directly on the stored rows
    const [event] = await db.sql.begin((tx) =>
      emitExamChanges(tx, { userId, upsertedExamIds: [id], context: createRootExamsEventContext() }),
    );
    const ids = (event.payload as AssessmentExamLiveState).subjectResults.map((s) => s.subjectId);
    expect(ids).toEqual(Array.from({ length: 64 }, (_, i) => `legacy-${String(i).padStart(2, "0")}`));
  });

  it("an exam the contract cannot represent (unknown type, year 10000 / BC date, infinite or year-12000 created_at) never blocks a write and is only ever emitted as a tombstone (§6 D2)", async () => {
    const userId = randomUUID();
    const ok = await repo.createExam(userId, exam({ date: "2026-03-03" }));
    const legacy = [
      await insertLegacyExam(userId, { type: "eski_tip" }),
      await insertLegacyExam(userId, { date: "10000-01-01" }),
      await insertLegacyExam(userId, { date: "0044-03-15 BC" }),
      await insertLegacyExam(userId, { createdAt: "infinity" }),
      await insertLegacyExam(userId, { createdAt: "12000-01-01 00:00:00+00" }),
      await insertLegacyExam(userId, { createdAt: "0010-01-01 00:00:00+00 BC" }),
    ];
    const before = await streamRow(userId);
    // one emission over a representable exam and all the unrepresentable ones: a tombstone per unrepresentable exam
    // (ascending examId), then the ONE live state; exactly one sequence per event (gapless)
    const emitted = await db.sql.begin((tx) =>
      emitExamChanges(tx, { userId, upsertedExamIds: [...legacy, ok.id], context: createRootExamsEventContext() }),
    );
    expect(emitted.map((e) => e.payload)).toEqual([
      ...[...legacy].sort().map((examId) => ({ userId, examId, deleted: true })),
      await sourceExamState(userId, ok.id),
    ]);
    expect(emitted.map((e) => e.aggregateVersion)).toEqual(Array.from({ length: 7 }, (_, i) => before + 1 + i));
    expect(await streamRow(userId)).toBe(before + 7);

    // an update through the repository that keeps the far-future date commits and emits that exam's tombstone
    const farFuture = legacy[1];
    const events = await emittedBy(userId, async () => {
      expect(await repo.updateExam(userId, farFuture, exam({ date: undefined }))).toBe(true);
    });
    expect(events.map((e) => e.payload)).toEqual([{ userId, examId: farFuture, deleted: true }]);
    expect(await streamRow(userId)).toBe(before + 8);

    // an update that gives the unknown-type exam a valid type makes it representable: it emits
    const fixed = await emittedBy(userId, () => repo.updateExam(userId, legacy[0], exam({ type: "gk_brans" })));
    expect(fixed).toHaveLength(1);
    expect((fixed[0].payload as AssessmentExamLiveState).type).toBe("gk_brans");

    // deleting an unrepresentable exam still emits its (always representable) tombstone
    const tomb = await emittedBy(userId, () => repo.deleteExam(userId, legacy[3]));
    expect(tomb.map((e) => e.payload)).toEqual([{ userId, examId: legacy[3], deleted: true }]);

    // the snapshot leaves every remaining unrepresentable exam out instead of failing the learner
    const snapshot = await repo.getExamSnapshot({ userId, limit: 100 });
    const snapIds = snapshot.exams.map((e) => e.examId).sort();
    expect(snapIds).toEqual([ok.id, legacy[0]].sort());
    await expectSnapshotEqualsReplay(userId);
  });

  it("a mixed sequence of writes leaves one gapless stream whose LAST event per exam equals the exam's current state (or a tombstone)", async () => {
    const userId = randomUUID();
    const a = await repo.createExam(userId, exam({ date: "2026-01-10" }));
    const b = await repo.createExam(userId, exam({ date: "2026-01-11", subjectResults: [{ subjectId: "x", correct: 3, wrong: 3, blank: 0 }] }));
    await repo.updateExam(userId, a.id, exam({ date: "2026-01-12", totalQuestions: 50 }));
    const c = await repo.createExam(userId, exam({ date: "2026-01-13" }));
    await repo.deleteExam(userId, b.id);
    await repo.updateExam(userId, c.id, exam({ type: "gy_brans" }));

    const events = await expectGaplessStream(userId);
    const last = new Map<string, AssessmentExamState>();
    for (const e of events) last.set(e.payload.examId, e.payload);
    expect(last.get(b.id)).toEqual({ userId, examId: b.id, deleted: true });
    expect(last.get(a.id)).toEqual(await sourceExamState(userId, a.id));
    expect(last.get(c.id)).toEqual(await sourceExamState(userId, c.id));
  });
});

describe("W4-M producer — lineage", () => {
  it("a write stamps the caller's lineage; without one it is its own root (fresh correlation id, null causation)", async () => {
    const userId = randomUUID();
    const ctx = { correlationId: "w4m-corr-1", causationId: "w4m-cause-1", traceparent: null, tracestate: null };
    const [stamped] = await emittedBy(userId, () => repo.createExam(userId, exam(), { eventContext: ctx }));
    expect(stamped.correlationId).toBe("w4m-corr-1");
    expect(stamped.causationId).toBe("w4m-cause-1");
    expect(stamped.traceId).toBe("w4m-corr-1");

    const [root] = await emittedBy(userId, () => repo.createExam(userId, exam()));
    expect(root.correlationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(root.correlationId).not.toBe(userId);
    expect(root.causationId).toBeNull();
  });

  it("the HTTP routes thread the ingress lineage into create, update, delete and import", async () => {
    const userId = randomUUID();
    const token = "w4m-producer-jwt";
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(token, { sub: userId, role: "authenticated" });
    const app: ExamsAppInstance = createExamsApp({
      config: { port: 0, environment: "test", serviceName: "kpss-exams-w4m-producer" },
      verifier,
      repository: repo,
    });
    try {
      const base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
      const call = async (method: string, path: string, body: unknown, n: string) => {
        const res = await fetch(`${base}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { "content-type": "application/json" }),
            [HEADER_CORRELATION_ID]: `w4m-http-corr-${n}`,
            [HEADER_CAUSATION_ID]: `w4m-http-cause-${n}`,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        expect(res.status, `${method} ${path}`).toBe(200);
        return res.json() as Promise<{ id?: string }>;
      };
      let id = "";
      const created = await emittedBy(userId, async () => {
        id = String((await call("POST", "/v1/exams", exam(), "1")).id);
      });
      const updated = await emittedBy(userId, () => call("PUT", `/v1/exams/${id}`, exam({ totalQuestions: 80 }), "2"));
      const deleted = await emittedBy(userId, () => call("DELETE", `/v1/exams/${id}`, undefined, "3"));
      const imported = await emittedBy(userId, () =>
        call(
          "PUT",
          "/v1/exams/import",
          { exams: [{ id: randomUUID(), date: "2026-01-01", name: "i", type: "genel_deneme", totalQuestions: 5 }] },
          "4",
        ),
      );
      for (const [events, n] of [[created, "1"], [updated, "2"], [deleted, "3"], [imported, "4"]] as const) {
        expect(events, n).toHaveLength(1);
        expect(events[0].correlationId, n).toBe(`w4m-http-corr-${n}`);
        expect(events[0].causationId, n).toBe(`w4m-http-cause-${n}`);
      }

      // a request refused by validation writes nothing and emits nothing
      const refused = await emittedBy(userId, async () => {
        const res = await fetch(`${base}/v1/exams`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ ...exam(), type: "bilinmeyen" }),
        });
        expect(res.status).toBe(400);
      });
      expect(refused).toEqual([]);
    } finally {
      await app.close();
    }
  });
});

describe("W4-M producer — the import route refuses what the projection source could not carry (§6 D3)", () => {
  it("an unrepresentable createdAt or a non-calendar / year-0000 date is a 400 that writes and emits nothing; RFC 3339 offsets are accepted", async () => {
    const userId = randomUUID();
    const token = "w4m-import-validation-jwt";
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(token, { sub: userId, role: "authenticated" });
    const app: ExamsAppInstance = createExamsApp({
      config: { port: 0, environment: "test", serviceName: "kpss-exams-w4m-import-validation" },
      verifier,
      repository: repo,
    });
    try {
      const base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
      const kept = await repo.createExam(userId, exam({ date: "2026-07-01" }));
      const put = async (row: Record<string, unknown>) => {
        const res = await fetch(`${base}/v1/exams/import`, {
          method: "PUT",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({
            exams: [{ id: kept.id, date: "2026-07-01", name: "R", type: "genel_deneme", totalQuestions: 5, ...row }],
          }),
        });
        return res.status;
      };
      const refused = [
        { createdAt: "infinity" },
        { createdAt: "-infinity" },
        { createdAt: "0001-01-01 00:00:00+00 BC" },
        { createdAt: "12000-01-01T00:00:00Z" },
        { createdAt: "9999-12-31T23:59:59-05:00" },
        { createdAt: "0001-01-01T00:30:00+01:00" },
        { createdAt: "2026-02-30T10:00:00Z" },
        { createdAt: "2026-07-01T24:00:00Z" },
        { createdAt: "2026-07-01T10:00:60Z" },
        { createdAt: "2026-07-01T10:00:00.1234567Z" },
        { createdAt: "2026-07-01" },
        { createdAt: "yesterday" },
        { date: "2025-02-30" },
        { date: "0000-01-01" },
      ];
      for (const row of refused) {
        const events = await emittedBy(userId, async () => {
          expect(await put(row), JSON.stringify(row)).toBe(400);
        });
        expect(events, JSON.stringify(row)).toEqual([]);
      }
      expect(await readExamsStreamSequence(db.sql, userId)).toBe(1);
      expect((await repo.getExamById(userId, kept.id))?.name).not.toBe("R");

      const accepted = [
        "2026-07-01T10:00:00.250Z",
        "2026-07-01T10:00:00Z",
        "2026-07-01T13:00:00+03:00",
        "2026-07-01 10:00:00.123456+00",
        "0001-01-01T00:00:00Z",
        "9999-12-31T23:59:59.999999Z",
      ];
      for (const createdAt of accepted) {
        const events = await emittedBy(userId, async () => {
          expect(await put({ createdAt }), createdAt).toBe(200);
        });
        // one live event: the re-imported exam is representable
        expect(events.map((e) => e.payload.deleted), createdAt).toEqual([false]);
      }
      await expectSnapshotEqualsReplay(userId);
    } finally {
      await app.close();
    }
  });
});
