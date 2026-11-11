/**
 * W4-M — the Assessment (practice exams) projection source END TO END across the service boundary
 * (docs/architecture/W4M_ASSESSMENT_SOURCE.md §5), over the REAL code of both services and three distinct logical
 * databases (embedded PGlite each under `npm test`, or the repository's live lanes when `TEST_EXAMS_DATABASE_URL` /
 * `EVENT_BACKBONE_DATABASE_URL` / `TEST_READ_API_DATABASE_URL` are set). Mirror of `w4l-planner-source-e2e.test.ts`:
 *
 *   exams write (PostgresExamsRepository: create / update / delete / import) → exams `domain_outbox` (same transaction)
 *     → exams relay (`relayDrainOnce`, PostgresEventBackbone) → shared `event_backbone.messages`
 *     → read-api consume (the composed runtime) → L4 gap buffer while WARMING
 *     → historical bootstrap through the REAL exams snapshot route (HTTP, Stage-1 caller `read-api`)
 *     → L4 `learner_home_exams` / `learner_home_exam_subject_results`, then live exam events (incl. tombstones).
 *
 * Only the Account / Preparation owner (eligibility + migrated baseline) and the unused Progress, Planner and Analytics
 * (W4-N) destinations are local stand-ins — they are not part of the exams source path.
 *
 * Also proves the shared 262 144-byte envelope bound for the exams source: a worst-case exam (64 subject results,
 * 128-character subject ids of 1-, 2- and 4-byte characters, every count / net at its extreme) passes the contract
 * validator and is admitted by the exams outbox, the backbone and the read-api gap buffer.
 *
 * Expected values are read RAW from the exams tables with SQL (never through either service's mapper) and compared with
 * the L4 tables read RAW the same way. Placement: a root test (`src/test/`), because a service test must not import
 * another service (scope fences); test files are outside the runtime boundary audit. Synthetic learners and credentials
 * only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS,
  ASSESSMENT_SUBJECT_ID_MAX_LENGTH,
  compareAssessmentSubjectIds,
  validateAssessmentExamChangedEvent,
  type AssessmentExamChangedEvent,
  type AssessmentExamLiveState,
  type CreateExamRequest,
} from "@kpss/contracts";
// --- Exams (producer) ---
import { createTestExamsDatabase, type TestPostgresInstance } from "../../services/exams-api/src/__tests__/test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "../../services/exams-api/src/__tests__/test-backbone-helper.js";
import { PostgresExamsRepository } from "../../services/exams-api/src/adapters/postgres-exams-repository.js";
import { createExamsApp, type ExamsAppInstance } from "../../services/exams-api/src/app.js";
import { relayDrainOnce } from "../../services/exams-api/src/events/outbox-relay.js";
import { PostgresEventBackbone } from "../../services/exams-api/src/events/postgres-event-backbone.js";
import { readExamsStreamSequence } from "../../services/exams-api/src/events/exams-stream.js";
import { buildExamChangedV1 } from "../../services/exams-api/src/events/materialize-exam-changed.js";
import { insertExamsOutboxEvent } from "../../services/exams-api/src/events/exams-outbox-writer.js";
// --- Read API (consumer) ---
import { composeReadApiRuntime, type ReadApiRuntime } from "../../services/read-api/src/runtime/composition.js";
import { LEARNER_HOME_PROJECTION } from "../../services/read-api/src/projection/study-session-source.js";
import { ASSESSMENT_EXAMS_SOURCE_NAME } from "../../services/read-api/src/projection/assessment-exams-source.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../services/read-api/src/sources/preparation-baseline-client.js";
import { json, startTestOwner, type TestOwner } from "../../services/read-api/src/__tests__/source-test-server.js";
import { createTestL4Database, type TestDb } from "../../services/read-api/src/__tests__/test-db.js";

const PREP = "00000000-0000-4000-8000-0000000f0e3e";
const READ_API_TO_EXAMS = "synthetic-w4m-e2e-read-api-to-exams-credential";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const ENVELOPE_CAP = 262_144;

let examsDb: TestPostgresInstance;
let backboneDb: TestBackboneInstance;
let l4: TestDb;
let repo: PostgresExamsRepository;
let backbone: PostgresEventBackbone;
let examsApp: ExamsAppInstance;
let platform: TestOwner;
let progress: TestOwner;
let planner: TestOwner;
let analytics: TestOwner;
let rt: ReadApiRuntime;

beforeAll(async () => {
  examsDb = await createTestExamsDatabase();
  backboneDb = await createTestEventBackbone(); // the Exams relay's OWN backbone migration (pinned equal to Planner's)
  l4 = await createTestL4Database();
  repo = new PostgresExamsRepository(examsDb.sql);
  backbone = new PostgresEventBackbone(backboneDb.sql);
  // A persistent live exams DB may hold unrelated pending rows from other runs: start from an empty queue.
  await examsDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;

  // The REAL Exams HTTP service; its Stage-1 registry knows exactly the read-api caller.
  examsApp = createExamsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-exams-w4m-e2e",
      serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO_EXAMS }),
    },
    verifier: new TestTokenVerifier(),
    repository: repo,
  });
  const examsBase = `http://127.0.0.1:${(await examsApp.server.listen(0)).port}`;

  // Stand-ins OUTSIDE the exams path: the Account / Preparation owner states every learner eligible.
  platform = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId, eligible: true });
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });
  progress = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the exams path
  planner = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the exams path
  analytics = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the exams path (W4-N source)

  rt = composeReadApiRuntime({
    l4: l4.sql,
    backbone: backboneDb.sql,
    platform: { baseUrl: platform.baseUrl, credential: "synthetic-w4m-e2e-platform-credential", ...SOURCE_CONFIG },
    progress: { baseUrl: progress.baseUrl, credential: "synthetic-w4m-e2e-progress-credential", ...SOURCE_CONFIG },
    planner: { baseUrl: planner.baseUrl, credential: "synthetic-w4m-e2e-planner-credential", ...SOURCE_CONFIG },
    exams: { baseUrl: examsBase, credential: READ_API_TO_EXAMS, ...SOURCE_CONFIG },
    analytics: { baseUrl: analytics.baseUrl, credential: "synthetic-w4m-e2e-analytics-credential", ...SOURCE_CONFIG },
    batchSize: 100,
  });
});

afterAll(async () => {
  await Promise.allSettled([examsApp?.close(), platform?.close(), progress?.close(), planner?.close(), analytics?.close()]);
  await Promise.allSettled([examsDb?.close(), backboneDb?.close(), l4?.close()]);
});

/** Drain the exams outbox to the backbone until nothing is pending. Returns the number published. */
async function relayAll(): Promise<number> {
  let published = 0;
  for (let i = 0; i < 50; i++) {
    const r = await relayDrainOnce(examsDb.sql, backbone, { batchSize: 200 });
    expect(r.failed, "relay failures").toBe(0);
    expect(r.rejectedBySourceAuthority, "relay source-authority rejections").toBe(0);
    published += r.published;
    if (r.claimed === 0) return published;
  }
  throw new Error("relay did not drain");
}

/** Consume the backbone until the read-api consumer has nothing pending. Returns the summed outcomes. */
async function consumeAll(): Promise<Record<string, number>> {
  const outcomes: Record<string, number> = {};
  for (let i = 0; i < 50; i++) {
    const pass = await rt.consume();
    for (const [k, v] of Object.entries(pass.byOutcome)) outcomes[k] = (outcomes[k] ?? 0) + v;
    if (Number((await rt.projectionStats()).backbonePending) === 0) return outcomes;
  }
  throw new Error("consumer did not drain");
}

async function examsStream(userId: string): Promise<{ state: string; lastApplied: number } | null> {
  const rows = await l4.sql`
    SELECT stream_state, last_applied_sequence FROM projection_checkpoints
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND projection_version = ${LEARNER_HOME_PROJECTION.version}
      AND source_name = ${ASSESSMENT_EXAMS_SOURCE_NAME} AND source_stream = ${userId}
  `;
  return rows[0] ? { state: String(rows[0].stream_state), lastApplied: Number(rows[0].last_applied_sequence) } : null;
}

async function gapBufferRows(userId: string): Promise<Array<{ sequence: number; size: number }>> {
  const rows = await l4.sql`
    SELECT sequence, pg_column_size((envelope::text)::jsonb) AS size FROM projection_gap_buffer
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND source_name = ${ASSESSMENT_EXAMS_SOURCE_NAME} AND source_stream = ${userId}
    ORDER BY sequence
  `;
  return rows.map((r) => ({ sequence: Number(r.sequence), size: Number(r.size) }));
}

/**
 * One normalized exam (identical shape for both stores, so source and projection compare field by field). Timestamps
 * and nets are rendered by SQL to text (`to_char` in UTC with microseconds, `NUMERIC(5,2)::text`), never by a mapper.
 */
interface Exam {
  examId: string;
  date: string;
  createdAt: string;
  type: string;
  totalQuestions: number;
  subjectResults: Array<{ subjectId: string; correct: number; wrong: number; blank: number; net: string }>;
}

const UTC_MICROS = `YYYY-MM-DD"T"HH24:MI:SS.US"Z"`;

function assemble(
  exams: ReadonlyArray<Record<string, unknown>>,
  results: ReadonlyArray<Record<string, unknown>>,
): Exam[] {
  return exams.map((e) => ({
    examId: String(e.id),
    date: String(e.d),
    createdAt: String(e.c),
    type: String(e.t),
    totalQuestions: Number(e.total_questions),
    subjectResults: results
      .filter((r) => String(r.exam) === String(e.id))
      .map((r) => ({
        subjectId: String(r.subject_id),
        correct: Number(r.correct),
        wrong: Number(r.wrong),
        blank: Number(r.blank),
        net: String(r.net),
      })),
  }));
}

/** The learner's authoritative exams, read RAW from the Exams DB, in snapshot order (independent of both mappers). */
async function sourceState(userId: string): Promise<Exam[]> {
  const exams = await examsDb.sql.unsafe(
    `SELECT id::text AS id, to_char(date, 'YYYY-MM-DD') AS d, to_char(created_at AT TIME ZONE 'UTC', '${UTC_MICROS}') AS c,
            type AS t, total_questions
     FROM exams WHERE user_id = $1::uuid ORDER BY date DESC, created_at DESC, id ASC`,
    [userId],
  );
  const results = await examsDb.sql.unsafe(
    `SELECT exam_id::text AS exam, subject_id, correct, wrong, blank, net::text AS net
     FROM exam_subject_results WHERE user_id = $1::uuid ORDER BY exam_id, subject_id COLLATE "C"`,
    [userId],
  );
  return assemble(exams, results);
}

/** The learner's PROJECTED exams, read RAW from the read-api L4 tables, in the same order. */
async function projectedState(userId: string): Promise<Exam[]> {
  const v = LEARNER_HOME_PROJECTION.version;
  const exams = await l4.sql.unsafe(
    `SELECT exam_id::text AS id, to_char(exam_date, 'YYYY-MM-DD') AS d,
            to_char(exam_created_at AT TIME ZONE 'UTC', '${UTC_MICROS}') AS c, exam_type AS t, total_questions
     FROM learner_home_exams WHERE projection_version = $1 AND user_id = $2::uuid
     ORDER BY exam_date DESC, exam_created_at DESC, exam_id ASC`,
    [v, userId],
  );
  const results = await l4.sql.unsafe(
    `SELECT exam_id::text AS exam, subject_id, correct, wrong, blank, net::text AS net
     FROM learner_home_exam_subject_results WHERE projection_version = $1 AND user_id = $2::uuid
     ORDER BY exam_id, subject_id COLLATE "C"`,
    [v, userId],
  );
  return assemble(exams, results);
}

/** A create request; subject ids deliberately NOT in code-point order (upper/lower case, a Turkish letter). */
function examRequest(date: string, type: CreateExamRequest["type"], name: string): CreateExamRequest {
  return {
    date,
    name,
    publisher: "W4-M e2e yayınevi",
    type,
    durationMin: 135,
    totalQuestions: 120,
    note: "free text that must never leave the Exams service",
    subjectResults: [
      { subjectId: "turkce", correct: 25, wrong: 7, blank: 8 },
      { subjectId: "Matematik", correct: 18, wrong: 10, blank: 2 },
      { subjectId: "çağdaş-tarih", correct: 0, wrong: 9, blank: 1 },
      { subjectId: "cografya", correct: 12, wrong: 0, blank: 6 },
    ],
    topicResults: [{ topicId: "problemler", correctCount: 4, wrongCount: 1, blankCount: 0 }],
  };
}

describe("W4-M end to end — exams write → outbox → relay → backbone → read-api → L4", () => {
  it("historical bootstrap through the real snapshot route, then live exam events, keep L4 equal to the exams source", async () => {
    const userId = randomUUID();

    // 1. REAL exams writes: three creates → three events in the exams outbox (each in its write's transaction)
    const a = await repo.createExam(userId, examRequest("2026-07-01", "genel_deneme", "A"));
    const b = await repo.createExam(userId, examRequest("2026-07-01", "gy_brans", "B")); // same date: createdAt breaks the tie
    const c = await repo.createExam(userId, examRequest("2026-06-20", "konu_denemesi", "C"));
    expect(await readExamsStreamSequence(examsDb.sql, userId)).toBe(3);
    expect(await relayAll()).toBe(3);
    const onBackbone = await backboneDb.sql`
      SELECT count(*)::int AS n FROM event_backbone.messages WHERE aggregate_id = ${userId} AND event_type = 'assessment.exam.changed'
    `;
    expect(Number(onBackbone[0].n)).toBe(3);

    // 2. the read-api consumes them: the learner has no baseline yet, so all 3 are BUFFERED (WARMING), nothing projected
    const buffered = await consumeAll();
    expect(buffered.BUFFERED_WARMING).toBeGreaterThanOrEqual(3);
    expect(await examsStream(userId)).toMatchObject({ state: "WARMING" });
    expect((await gapBufferRows(userId)).map((r) => r.sequence)).toEqual([1, 2, 3]);
    expect(await projectedState(userId)).toEqual([]);
    expect(await rt.listWarmingLearners(500, [], ASSESSMENT_EXAMS_SOURCE_NAME)).toContain(userId);

    // 3. another real write lands (update of A → sequence 4) but is NOT relayed yet — the snapshot will include it
    const updated = examRequest("2026-07-02", "genel_deneme", "A (düzeltildi)");
    updated.totalQuestions = 60;
    updated.subjectResults = [{ subjectId: "Matematik", correct: 30, wrong: 7, blank: 3 }];
    expect(await repo.updateExam(userId, a.id, updated)).toBe(true);
    expect(await readExamsStreamSequence(examsDb.sql, userId)).toBe(4);

    // 4. historical bootstrap: the read-api calls the REAL exams snapshot route (Stage-1 caller read-api) and attaches
    //    the learner's live exams at W = 4; the buffered 1..3 are covered by the baseline
    const result = await rt.examsOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 4 }, itemCount: 3, streamState: "LIVE" });
    expect(await examsStream(userId)).toEqual({ state: "LIVE", lastApplied: 4 });
    expect(await gapBufferRows(userId)).toEqual([]);
    const afterBootstrap = await projectedState(userId);
    expect(afterBootstrap.map((e) => e.examId)).toEqual([a.id, b.id, c.id]); // date DESC, createdAt DESC
    expect(afterBootstrap).toEqual(await sourceState(userId));
    // literal expectations, independent of every mapper: code-point subject order and NUMERIC(5,2) nets
    expect(afterBootstrap[0]).toMatchObject({ date: "2026-07-02", totalQuestions: 60, subjectResults: [{ subjectId: "Matematik", correct: 30, wrong: 7, blank: 3, net: "28.25" }] });
    expect(afterBootstrap[1].subjectResults.map((s) => [s.subjectId, s.net])).toEqual([
      ["Matematik", "15.50"],
      ["cografya", "12.00"],
      ["turkce", "23.25"],
      ["çağdaş-tarih", "-2.25"],
    ]);

    // 5. the late relay of event 4 is a duplicate of the baseline: consumed and acked, nothing changes
    expect(await relayAll()).toBe(1);
    await consumeAll();
    expect(await examsStream(userId)).toEqual({ state: "LIVE", lastApplied: 4 });
    expect(await projectedState(userId)).toEqual(afterBootstrap);

    // 6. live: create (5), delete (6, tombstone), then an import that replaces the learner's slice — A re-inserted
    //    under its id, B removed, two new exams (C, D removed → tombstones; A, E, F live → 5 events, 7..11)
    const d = await repo.createExam(userId, examRequest("2026-07-10", "gk_brans", "D"));
    expect(await repo.deleteExam(userId, c.id)).toBe(true);
    expect(await readExamsStreamSequence(examsDb.sql, userId)).toBe(6);
    expect(await examsDb.sql`SELECT 1 FROM exams WHERE id = ${d.id}::uuid`).toHaveLength(1);
    const e = randomUUID();
    const f = randomUUID();
    await repo.importBackup(userId, {
      exams: [
        { id: a.id, date: "2026-07-02", name: "A", publisher: null, type: "genel_deneme", durationMin: null, totalQuestions: 60, note: null, createdAt: "2026-07-02T08:00:00.123456Z" },
        { id: e, date: "2026-08-01", name: "E", publisher: null, type: "gy_brans", durationMin: 90, totalQuestions: 60, note: "x", createdAt: "2026-08-01T09:30:00Z" },
        { id: f, date: "2026-08-01", name: "F", publisher: null, type: "konu_denemesi", durationMin: null, totalQuestions: 20, note: null, createdAt: "2026-08-01T09:30:00.5Z" },
      ],
      examSubjectResults: [
        { id: randomUUID(), examId: a.id, subjectId: "Matematik", correct: 30, wrong: 7, blank: 3 },
        { id: randomUUID(), examId: e, subjectId: "tarih", correct: 40, wrong: 20, blank: 0 },
        { id: randomUUID(), examId: e, subjectId: "Tarih", correct: 1, wrong: 3, blank: 56 },
      ],
      examTopicResults: [],
    });
    const sequence = await readExamsStreamSequence(examsDb.sql, userId);
    expect(sequence).toBe(11);
    expect(await relayAll()).toBe(sequence - 4);
    const live = await consumeAll();
    // The events of ONE write share the outbox `created_at`, so the relay may publish them in either order: a later
    // sequence that arrives first is BUFFERED_GAP and applied when the missing one lands. Never quarantined.
    expect(Object.keys(live).every((outcome) => outcome === "APPLIED" || outcome === "BUFFERED_GAP"), JSON.stringify(live)).toBe(true);
    expect((live.APPLIED ?? 0) + (live.BUFFERED_GAP ?? 0)).toBe(sequence - 4);
    expect(await examsStream(userId)).toEqual({ state: "LIVE", lastApplied: sequence });
    expect(await gapBufferRows(userId)).toEqual([]);
    const final = await projectedState(userId);
    expect(final).toEqual(await sourceState(userId));
    expect(final.map((x) => x.examId)).toEqual([f, e, a.id]); // `…:00.5Z` is later than `…:00Z`
    expect(final[0]).toMatchObject({ createdAt: "2026-08-01T09:30:00.500000Z", type: "konu_denemesi", subjectResults: [] });
    expect(final[1].subjectResults).toEqual([
      { subjectId: "Tarih", correct: 1, wrong: 3, blank: 56, net: "0.25" },
      { subjectId: "tarih", correct: 40, wrong: 20, blank: 0, net: "35.00" },
    ]);
    expect(final[2].createdAt).toBe("2026-07-02T08:00:00.123456Z");
    for (const gone of [b.id, c.id, d.id]) expect(final.some((x) => x.examId === gone)).toBe(false);
    const orphanResults = await l4.sql`
      SELECT count(*)::int AS n FROM learner_home_exam_subject_results r
      WHERE r.user_id = ${userId}::uuid
        AND NOT EXISTS (SELECT 1 FROM learner_home_exams x WHERE x.projection_version = r.projection_version AND x.user_id = r.user_id AND x.exam_id = r.exam_id)
    `;
    expect(Number(orphanResults[0].n)).toBe(0);
  });
});

/** An exam with every field at its contract extreme: 64 subject results with 128-character ids. */
function worstCaseExam(userId: string, idChar: string): AssessmentExamLiveState {
  const subjectResults = Array.from({ length: ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS }, (_, i) => ({
    // 2 distinguishing ASCII digits + 126 characters of the given width = 128 characters
    subjectId: String(i).padStart(2, "0") + idChar.repeat(ASSESSMENT_SUBJECT_ID_MAX_LENGTH - 2),
    correct: 32767,
    wrong: 32767,
    blank: 32767,
    net: -999.99,
  })).sort((x, y) => compareAssessmentSubjectIds(x.subjectId, y.subjectId));
  return {
    userId,
    examId: randomUUID(),
    deleted: false,
    date: "2026-12-31",
    createdAt: "2026-12-31T23:59:59.999999Z",
    type: "konu_denemesi", // the longest exam type literal
    totalQuestions: 32767,
    subjectResults,
  };
}

function worstCaseEvent(exam: AssessmentExamLiveState, sequence: number): AssessmentExamChangedEvent {
  return buildExamChangedV1(
    { userId: exam.userId, streamSequence: sequence, eventId: randomUUID(), occurredAt: "2026-12-31T23:59:59.999Z" },
    exam,
    {
      correlationId: "c".repeat(64),
      causationId: "d".repeat(64),
      traceparent: `00-${"a".repeat(32)}-${"b".repeat(16)}-01`,
      tracestate: `vendor=${"v".repeat(505)}`, // 512 characters, the tracestate maximum
    },
  );
}

/** The uncompressed byte size the `pg_column_size(envelope)` CHECKs measure for this envelope. */
async function envelopeBytes(event: AssessmentExamChangedEvent): Promise<number> {
  const [row] = await examsDb.sql`SELECT pg_column_size(${JSON.stringify(event)}::jsonb) AS size`;
  return Number(row.size);
}

describe("W4-M — a worst-case exam fits the shared 262 144-byte envelope bound end to end", () => {
  // Subject id characters by UTF-8 width: ASCII (1 byte), Turkish 'ğ' (2 bytes), an emoji (4 bytes, a surrogate pair).
  const WIDTHS: Array<[string, string]> = [
    ["1-byte (ASCII)", "s"],
    ["2-byte (Turkish)", "ğ"],
    ["4-byte (emoji)", "\u{1F4DA}"],
  ];

  it.each(WIDTHS)(
    "%s subject ids: passes the contract validator and is admitted by the exams outbox, the backbone and the read-api gap buffer",
    async (_name, idChar) => {
      const userId = randomUUID();
      const exam = worstCaseExam(userId, idChar);
      const event = worstCaseEvent(exam, 1);
      expect(validateAssessmentExamChangedEvent(event)).toBe(true);
      expect(event.payload.deleted).toBe(false);
      if (event.payload.deleted) throw new Error("unreachable");
      expect(event.payload.subjectResults).toHaveLength(64);
      for (const s of event.payload.subjectResults) expect(Array.from(s.subjectId)).toHaveLength(128);
      expect(event.tracestate).toHaveLength(512);
      const bytes = await envelopeBytes(event);
      expect(bytes).toBeGreaterThan(8192);
      expect(bytes).toBeLessThanOrEqual(ENVELOPE_CAP);

      // exams outbox (its own CHECK), written the way every exams write path writes it
      await examsDb.sql.begin(async (tx) => {
        await insertExamsOutboxEvent(tx, event);
      });
      // relay → backbone (its own CHECK)
      expect(await relayAll()).toBe(1);
      const [onBackbone] = await backboneDb.sql`
        SELECT pg_column_size((envelope::text)::jsonb) AS size FROM event_backbone.messages WHERE event_id = ${event.eventId}::uuid
      `;
      expect(Number(onBackbone.size)).toBe(bytes);
      // read-api consume → the learner is WARMING → the envelope is buffered (the gap buffer's own CHECK)
      const outcomes = await consumeAll();
      expect(outcomes.BUFFERED_WARMING).toBeGreaterThanOrEqual(1);
      expect(await gapBufferRows(userId)).toEqual([{ sequence: 1, size: bytes }]);
    },
  );
});
