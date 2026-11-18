/**
 * W7-B — `progress.get-learning-baseline` v1 over real HTTP and the real PostgreSQL adapter (WAVE7_EXECUTION_BRIEF T6,
 * T22; embedded PG16 engine under `npm test`, the database of `TEST_PROGRESS_DATABASE_URL` when set).
 *
 *  - authorization BEFORE parsing: `read-api`, `core`, `platform-preparation`, a look-alike, the Stage-0 principal and an
 *    unauthenticated request get the identical 403 (even with a malformed query), and the source is never read;
 *  - strict parsing: a missing / out-of-range / non-decimal `limit`, a malformed `afterUserId` or an unknown key → 400;
 *  - the response: ascending uuid keyset, `nextAfterUserId`, the five datasets through the T22 projection, raw free
 *    text, `hasPhoto`, `masteryComponentsText`, positions 0 when a stream row is absent, a stream-only learner present;
 *    every page satisfies the brief's §4 W7-C response shape (hand-written predicate, see BLOCKED-ON-SIBLING: the Ajv
 *    check against W7-C's committed schema is added once that schema exists);
 *  - wiring: `createProgressApp({ dbClient })` registers the route (the `PA/app.ts` line); the in-memory app does not.
 * Snapshot consistency under concurrent writers is proven only on PG17 (`learning-baseline.live-pg.test.ts`).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { createInMemoryProgressRepositories } from "../adapters/in-memory-progress-repository.js";
import { createLearningBaselineSource } from "../adapters/learning-baseline-source.js";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import { LEARNING_BASELINE_PATH } from "../routes/learning-baseline.js";
import { isLearningBaselinePage, type LearningBaselineRequest } from "../domain/learning-legacy-values.js";

const CRED: Record<string, string> = {
  "platform-learning": "synthetic-w7b-route-platform-learning-credential",
  "read-api": "synthetic-w7b-route-read-api-credential",
  core: "synthetic-w7b-route-core-credential",
  "platform-preparation": "synthetic-w7b-route-platform-preparation-credential",
  "platform-learning-ext": "synthetic-w7b-route-lookalike-credential",
};
const LEGACY = "synthetic-w7b-route-legacy-secret";
const own = (callerId: string) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] });

// learners in ascending uuid order; D has only a stream row (all rows deleted earlier)
const A = "a7000000-0000-4000-8000-00000000000a";
const B = "b7000000-0000-4000-8000-00000000000b";
const C = "c7000000-0000-4000-8000-00000000000c";
const D = "d7000000-0000-4000-8000-00000000000d";

let db: TestPostgresInstance;
let app: ProgressAppInstance;
let base: string;
const reads: LearningBaselineRequest[] = [];

async function seed(sql: TestPostgresInstance["sql"]): Promise<void> {
  const wa = "a7e00000-0000-4000-8000-000000000001";
  const sr = "a7f00000-0000-4000-8000-000000000001";
  await sql.unsafe(
    `INSERT INTO wrong_answers (id, user_id, subject_id, topic_id, photo_path, source, difficulty, mistake_reason, correct_reasoning, tags, status, consecutive_correct, created_at, updated_at)
     VALUES ($1::uuid, $2::uuid, 'matematik', 'temel-kavramlar', 'wa/photo.jpg', 'Deneme', 'zor', 'islem', 'Uzun gerekçe ğüş', ARRAY['a'], 'acik', 1,
             TIMESTAMPTZ '2025-02-01 10:00:00.250000+00', TIMESTAMPTZ '2025-02-02 10:00:00+00')`,
    [wa, A],
  );
  await sql.unsafe(
    `INSERT INTO sr_items (id, user_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count, created_at, updated_at)
     VALUES ($1::uuid, $2::uuid, 'yanlis', NULL, $3::uuid, 3, DATE '2025-03-01', 'aktif', 0, TIMESTAMPTZ '2025-02-01 10:00:01+00', TIMESTAMPTZ '2025-02-03 10:00:00+00')`,
    [sr, A, wa],
  );
  await sql.unsafe(
    `INSERT INTO sr_reviews (id, user_id, sr_item_id, reviewed_at, result, step_before, step_after) VALUES ('a7a00000-0000-4000-8000-000000000001'::uuid, $1::uuid, $2::uuid, TIMESTAMPTZ '2025-02-03 10:00:00+00', 'hatirladim', 1, 3)`,
    [A, sr],
  );
  await sql.unsafe(
    `INSERT INTO study_sessions (id, user_id, date, subject_id, topic_id, task_id, question_count, correct, wrong, blank, duration_min, source, created_at)
     VALUES ('a7c00000-0000-4000-8000-000000000002'::uuid, $1::uuid, DATE '2025-02-05', 'matematik', 'temel-kavramlar', 'a7d00000-0000-4000-8000-000000000001'::uuid, 10, 7, 2, 1, 25, 'Kitap', TIMESTAMPTZ '2025-02-05 08:00:00+00'),
            ('a7c00000-0000-4000-8000-000000000001'::uuid, $1::uuid, DATE '2025-02-04', 'turkce', 'paragraf', NULL, 0, 0, 0, 0, NULL, NULL, TIMESTAMPTZ '2025-02-04 08:00:00+00')`,
    [A],
  );
  await sql.unsafe(
    `INSERT INTO user_topic_progress (id, user_id, topic_id, is_completed, mastery_score, mastery_components, mastery_calculated_at, mastery_input_version, created_at, updated_at)
     VALUES ('a7b00000-0000-4000-8000-000000000001'::uuid, $1::uuid, 'temel-kavramlar', TRUE, 55, '{"b": 2, "a": [1, "ç"]}'::jsonb, TIMESTAMPTZ '2025-02-06 03:00:00+00', 9007199254740993, TIMESTAMPTZ '2025-02-01 00:00:00+00', TIMESTAMPTZ '2025-02-06 03:00:00+00')`,
    [A],
  );
  await sql.unsafe(`INSERT INTO study_session_stream (user_id, last_sequence) VALUES ($1::uuid, 7)`, [A]);
  await sql.unsafe(`INSERT INTO review_item_stream (user_id, last_sequence) VALUES ($1::uuid, 4)`, [A]);
  await sql.unsafe(`INSERT INTO learning_fact_stream (user_id, last_sequence) VALUES ($1::uuid, 11)`, [A]);
  await sql.unsafe(
    `INSERT INTO user_topic_progress (user_id, topic_id, created_at, updated_at) VALUES ($1::uuid, 'paragraf', TIMESTAMPTZ '2025-01-01 00:00:00+00', TIMESTAMPTZ '2025-01-01 00:00:00+00')`,
    [B],
  );
  await sql.unsafe(
    `INSERT INTO study_sessions (id, user_id, date, subject_id, topic_id, question_count, correct, wrong, blank, created_at) VALUES ('c7c00000-0000-4000-8000-000000000001'::uuid, $1::uuid, DATE '2025-01-02', 'tarih', 'x', 1, 1, 0, 0, TIMESTAMPTZ '2025-01-02 00:00:00+00')`,
    [C],
  );
  await sql.unsafe(`INSERT INTO study_session_stream (user_id, last_sequence) VALUES ($1::uuid, 3)`, [D]);
}

beforeAll(async () => {
  db = await createTestProgressDatabase();
  await seed(db.sql);
  const source = createLearningBaselineSource(db.sql);
  app = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w7b-route", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier: new TestTokenVerifier(),
    repositories: {
      ...createPostgresProgressRepositories(db.sql),
      learningBaseline: {
        getLearningBaselinePage: async (request) => {
          reads.push(request);
          return source.getLearningBaselinePage(request);
        },
      },
    },
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

async function denial(res: Response): Promise<{ status: number; error: Record<string, unknown> }> {
  const body = (await res.json()) as { error: Record<string, unknown> };
  const error = { ...body.error };
  delete error.requestId;
  delete error.timestamp;
  return { status: res.status, error };
}

describe("W7-B learning baseline — authorization before parsing", () => {
  it("every caller but platform-learning gets the identical 403, also with a malformed query, and nothing is read", async () => {
    const before = reads.length;
    const generic = await denial(await fetch(`${base}${LEARNING_BASELINE_PATH}?limit=5`));
    expect(generic).toEqual({ status: 403, error: { code: "FORBIDDEN", message: "Invalid service authentication credential.", statusCode: 403 } });
    for (const query of ["?limit=5", "?limit=0&afterUserId=x", "?bogus=1"]) {
      const url = `${base}${LEARNING_BASELINE_PATH}${query}`;
      for (const callerId of ["read-api", "core", "platform-preparation", "platform-learning-ext"]) {
        expect(await denial(await fetch(url, { headers: own(callerId) })), `${callerId} ${query}`).toEqual(generic);
      }
      // Stage-0 universal secret claiming the platform-learning identity, and an unauthenticated request
      expect(await denial(await fetch(url, { headers: { "x-service-auth": LEGACY, "x-service-caller": "platform-learning" } }))).toEqual(generic);
      expect(await denial(await fetch(url))).toEqual(generic);
      // a wrong credential for the right identity
      expect(await denial(await fetch(url, { headers: createServiceAuthHeaders({ callerId: "platform-learning", credential: "nope" }) }))).toEqual(generic);
    }
    expect(reads.length).toBe(before);
  });
});

describe("W7-B learning baseline — strict query parsing (400 VALIDATION, source untouched)", () => {
  it.each(["", "?limit=0", "?limit=21", "?limit=-1", "?limit=1e1", "?limit=5.0", "?limit=abc", "?limit=5&afterUserId=x", "?limit=5&afterUserId=a7000000-0000-4000-8000-00000000000", "?limit=5&userId=" + A])(
    "rejects %s",
    async (query) => {
      const before = reads.length;
      const res = await fetch(`${base}${LEARNING_BASELINE_PATH}${query}`, { headers: own("platform-learning") });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("BAD_REQUEST");
      expect(reads.length).toBe(before);
    },
  );
});

describe("W7-B learning baseline — the response", () => {
  async function page(query: string): Promise<Record<string, unknown>> {
    const res = await fetch(`${base}${LEARNING_BASELINE_PATH}${query}`, { headers: own("platform-learning") });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(isLearningBaselinePage(body), JSON.stringify(body).slice(0, 400)).toBe(true);
    return body;
  }

  it("pages the learners in ascending uuid order with a keyset cursor (stream-only learner included)", async () => {
    const p1 = await page("?limit=2");
    expect((p1.learners as Array<{ userId: string }>).map((l) => l.userId)).toEqual([A, B]);
    expect(p1.nextAfterUserId).toBe(B);
    const p2 = await page(`?limit=2&afterUserId=${B.toUpperCase()}`);
    expect((p2.learners as Array<{ userId: string }>).map((l) => l.userId)).toEqual([C, D]);
    expect(p2.nextAfterUserId).toBeNull();
    expect(await page(`?limit=20&afterUserId=${D}`)).toEqual({ learners: [], nextAfterUserId: null });
    const all = await page("?limit=20");
    expect((all.learners as Array<{ userId: string }>).map((l) => l.userId)).toEqual([A, B, C, D]);
    expect(all.nextAfterUserId).toBeNull();
  });

  it("returns every dataset through the T22 projection with raw free text, hasPhoto and masteryComponentsText", async () => {
    const [a, b, c, d] = (await page("?limit=4")).learners as Array<Record<string, unknown>>;
    expect(a.watermark).toEqual({ studySessionStream: 7, reviewItemStream: 4, learningFactStream: 11 });
    expect(a.studySessions).toEqual([
      { studySessionId: "a7c00000-0000-4000-8000-000000000001", date: "2025-02-04", subjectId: "turkce", topicId: "paragraf", taskId: null, questionCount: 0, correct: 0, wrong: 0, blank: 0, durationMin: null, source: null, createdAt: "2025-02-04T08:00:00.000000Z" },
      { studySessionId: "a7c00000-0000-4000-8000-000000000002", date: "2025-02-05", subjectId: "matematik", topicId: "temel-kavramlar", taskId: "a7d00000-0000-4000-8000-000000000001", questionCount: 10, correct: 7, wrong: 2, blank: 1, durationMin: 25, source: "Kitap", createdAt: "2025-02-05T08:00:00.000000Z" },
    ]);
    expect(a.wrongAnswers).toEqual([
      {
        wrongAnswerId: "a7e00000-0000-4000-8000-000000000001",
        subjectId: "matematik",
        topicId: "temel-kavramlar",
        hasPhoto: true,
        source: "Deneme",
        difficulty: "zor",
        mistakeReason: "islem",
        correctReasoning: "Uzun gerekçe ğüş",
        tags: ["a"],
        status: "acik",
        consecutiveCorrect: 1,
        examId: null,
        createdAt: "2025-02-01T10:00:00.250000Z",
        updatedAt: "2025-02-02T10:00:00.000000Z",
      },
    ]);
    expect(JSON.stringify(a)).not.toContain("wa/photo.jpg");
    expect(a.srItems).toEqual([
      { reviewItemId: "a7f00000-0000-4000-8000-000000000001", refType: "yanlis", topicId: null, wrongAnswerId: "a7e00000-0000-4000-8000-000000000001", currentStep: 3, nextReviewDate: "2025-03-01", status: "aktif", lapseCount: 0, createdAt: "2025-02-01T10:00:01.000000Z", updatedAt: "2025-02-03T10:00:00.000000Z" },
    ]);
    expect(a.srReviews).toEqual([
      { srReviewId: "a7a00000-0000-4000-8000-000000000001", reviewItemId: "a7f00000-0000-4000-8000-000000000001", result: "hatirladim", stepBefore: 1, stepAfter: 3, reviewedAt: "2025-02-03T10:00:00.000000Z" },
    ]);
    const [{ rendering }] = (await db.sql.unsafe(`SELECT mastery_components::text AS rendering FROM user_topic_progress WHERE user_id = $1::uuid`, [A])) as unknown as Array<{ rendering: string }>;
    expect(a.topicProgress).toEqual([
      {
        progressId: "a7b00000-0000-4000-8000-000000000001",
        topicKey: "temel-kavramlar",
        isCompleted: true,
        masteryScore: 55,
        masteryComponentsText: rendering,
        masteryCalculatedAt: "2025-02-06T03:00:00.000000Z",
        masteryInputVersion: "9007199254740993",
        createdAt: "2025-02-01T00:00:00.000000Z",
        updatedAt: "2025-02-06T03:00:00.000000Z",
      },
    ]);
    // positions are 0 when a stream row is absent; empty datasets are empty arrays, never omitted
    expect(b.watermark).toEqual({ studySessionStream: 0, reviewItemStream: 0, learningFactStream: 0 });
    expect((b.topicProgress as Array<Record<string, unknown>>)[0]).toMatchObject({ topicKey: "paragraf", isCompleted: false, masteryScore: 0, masteryComponentsText: null, masteryCalculatedAt: null, masteryInputVersion: "0" });
    expect(c.studySessions).toHaveLength(1);
    expect(d).toEqual({ userId: D, watermark: { studySessionStream: 3, reviewItemStream: 0, learningFactStream: 0 }, studySessions: [], wrongAnswers: [], srItems: [], srReviews: [], topicProgress: [] });
    // no preparation key anywhere in the response
    expect(JSON.stringify(a)).not.toMatch(/preparation/i);
  });
});

describe("W7-B learning baseline — wiring", () => {
  it("createProgressApp({ dbClient }) registers the route (PA/app.ts); the in-memory app does not", async () => {
    const wired = createProgressApp({
      config: { port: 0, environment: "test", serviceName: "kpss-progress-w7b-wired", serviceAuthCallersJson: JSON.stringify(CRED) },
      verifier: new TestTokenVerifier(),
      dbClient: db.sql,
    });
    const memory = createProgressApp({
      config: { port: 0, environment: "test", serviceName: "kpss-progress-w7b-memory", serviceAuthCallersJson: JSON.stringify(CRED) },
      verifier: new TestTokenVerifier(),
      repositories: createInMemoryProgressRepositories(),
    });
    try {
      expect(wired.repositories.learningBaseline).toBeDefined();
      const w = `http://127.0.0.1:${(await wired.server.listen(0)).port}`;
      const m = `http://127.0.0.1:${(await memory.server.listen(0)).port}`;
      const ok = await fetch(`${w}${LEARNING_BASELINE_PATH}?limit=1`, { headers: own("platform-learning") });
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as { learners: Array<{ userId: string }> }).learners.map((l) => l.userId)).toEqual([A]);
      expect((await fetch(`${m}${LEARNING_BASELINE_PATH}?limit=1`, { headers: own("platform-learning") })).status).toBe(404);
    } finally {
      await wired.close();
      await memory.close();
    }
  });

  it("a cursor past every learner yields an empty page (nothing invented)", async () => {
    const res = await fetch(`${base}${LEARNING_BASELINE_PATH}?limit=20&afterUserId=ffffffff-ffff-4fff-bfff-ffffffffffff`, { headers: own("platform-learning") });
    expect(await res.json()).toEqual({ learners: [], nextAfterUserId: null });
  });
});
