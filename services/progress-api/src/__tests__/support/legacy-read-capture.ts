/**
 * W7-B — capture of the progress-api LEGACY READ PATH (WAVE7_EXECUTION_BRIEF §4 W7-B scope (1)).
 *
 * The golden (`fixtures/w7-progress-read-golden.json`) is captured from the UNMODIFIED progress-api handlers on a seeded
 * PostgreSQL 17 database before any Wave 7 write path changes (W6-A lesson). The R1, R2 and R3 window gates re-run
 * `w7-progress-read-golden.test.ts` against it unmodified, so a Wave 7 producer change that alters what a legacy reader
 * sees fails there.
 *
 * What is captured, in this fixed order, against the real HTTP server and the real PostgreSQL repositories:
 *  1. seeding: `PUT /v1/progress/import` for two learners (fixed ids and timestamps), response values captured;
 *  2. reads, full normalized values: `/v1/progress/{overview,topics,topics/:id,export}`, `/v1/reviews/{active-topic-ids,due}`,
 *     `/v1/study-sessions` (+ task totals, single and batch), `/v1/wrong-answers`, `/v1/wrong-answers/:id`; internal
 *     `study-daily-activity`, `day-session-totals`, `ai-context`, `cron/{sr-debt,insight-inputs,candidates}`,
 *     `tasks/batch-total-questions`, `study-sessions/snapshot`, `review-items/snapshot`, `learner-state-evidence`; plus three
 *     error envelopes (404, 404, 403);
 *  3. mutating routes, RESPONSE SHAPE only (key set and JSON value kinds): `topics/:id/complete`, `reviews/submit`,
 *     study-session create / update / delete, wrong-answer create / update / delete, `cron/mastery`.
 *
 * Every read that accepts an explicit `today` gets the fixed {@link GOLDEN_TODAY}, so values do not move with the clock.
 * The normalization list is {@link GOLDEN_NORMALIZATION_LIST}; nothing else is normalized.
 */

import { createServiceAuthHeaders, TestTokenVerifier } from "@kpss/service-core";
import type postgres from "postgres";
import { createPostgresProgressRepositories } from "../../adapters/postgres-progress-repository.js";
import { createProgressApp, type ProgressAppInstance } from "../../app.js";

export const GOLDEN_FORMAT_VERSION = 1;

/** The fixed "today" passed to every read that accepts one. All seeded dates lie before it. */
export const GOLDEN_TODAY = "2025-03-20";

export const GOLDEN_USER_A = "7a000000-0000-4000-8000-00000000000a";
export const GOLDEN_USER_B = "7b000000-0000-4000-8000-00000000000b";
const TOKEN_A = "w7b-golden-jwt-user-a";
const TOKEN_B = "w7b-golden-jwt-user-b";

/** Synthetic Stage-1 pair credentials of the four internal workloads the captured routes serve. */
const CRED: Record<string, string> = {
  core: "synthetic-w7b-golden-core-credential",
  "read-api": "synthetic-w7b-golden-read-api-credential",
  "platform-preparation": "synthetic-w7b-golden-platform-preparation-credential",
  "planner-api": "synthetic-w7b-golden-planner-credential",
};

/** Documented normalization list (the ONLY rewrites applied to a captured body). */
export const GOLDEN_NORMALIZATION_LIST: readonly string[] = Object.freeze([
  "generated ids: a UUID string that is not a seeded id becomes <generated-id:N>, numbered by first appearance across the whole capture",
  "timestamps: an ISO-8601 date-time string whose instant is not a seeded instant becomes <timestamp> (server clock: NOW(), new Date())",
  "clock dates: a YYYY-MM-DD string that is not a seeded date and lies within 60 days of the capture clock becomes <clock-date> (server 'today', UTC or Istanbul)",
  "causal tokens: in value mode, the value of a top-level `causal` field becomes <causal> (shape mode keeps its shape)",
  "error.timestamp and error.requestId become <error-timestamp> / <error-request-id>",
  "cross-learner lists (cron/candidates, learner-state-evidence) are restricted to the two seeded learners, order kept",
  "mutating routes: only the response SHAPE is kept (object key sets, array element shapes, JSON value kinds)",
]);

export interface CapturedExchange {
  readonly name: string;
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly path: string;
  readonly mode: "value" | "shape";
  readonly status: number;
  readonly body: unknown;
}

export interface GoldenCapture {
  readonly formatVersion: number;
  readonly today: string;
  readonly normalization: readonly string[];
  readonly exchanges: readonly CapturedExchange[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Seed (fixed ids, fixed instants)
// ---------------------------------------------------------------------------------------------------------------------

const id = (prefix: string, n: number): string => `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const TASK_1 = id("7d000000", 1);
const TASK_2 = id("7d000000", 2);
const WA_1 = id("7e000000", 1);
const WA_2 = id("7e000000", 2);
const SR_1 = id("7f000000", 1);
const SR_2 = id("7f000000", 2);
const SR_3 = id("7f000000", 3);
const SS = [1, 2, 3, 4].map((n) => id("7c000000", n));
const REV = [1, 2].map((n) => id("70000000", n));
const SS_B = id("7c000000", 0x10);

function seedA(): Record<string, unknown> {
  return {
    userTopicProgress: [
      {
        topicId: "temel-kavramlar",
        isCompleted: true,
        masteryScore: 62,
        masteryComponents: { accuracy: 0.7, consistency: 0.5, recency: 0.6, sessionCount: 3 },
        masteryCalculatedAt: "2025-03-01T06:00:00.000Z",
        masteryInputVersion: 3,
      },
      { topicId: "paragraf", isCompleted: false, masteryScore: 0, masteryInputVersion: 1 },
    ],
    studySessions: [
      { id: SS[0], date: "2025-02-10", subjectId: "matematik", topicId: "temel-kavramlar", taskId: TASK_1, questionCount: 20, correct: 14, wrong: 4, blank: 2, durationMin: 30, source: "Deneme kitabı 1", createdAt: "2025-02-10T08:00:00.000Z" },
      { id: SS[1], date: "2025-02-11", subjectId: "matematik", topicId: "temel-kavramlar", taskId: TASK_1, questionCount: 10, correct: 8, wrong: 1, blank: 1, durationMin: null, source: null, createdAt: "2025-02-11T08:00:00.000Z" },
      { id: SS[2], date: "2025-02-11", subjectId: "turkce", topicId: "paragraf", taskId: TASK_2, questionCount: 15, correct: 10, wrong: 5, blank: 0, durationMin: 20, source: "Paragraf testi", createdAt: "2025-02-11T09:00:00.000Z" },
      { id: SS[3], date: "2025-03-19", subjectId: "turkce", topicId: "paragraf", taskId: null, questionCount: 12, correct: 9, wrong: 2, blank: 1, durationMin: 18, source: null, createdAt: "2025-03-19T07:30:00.000Z" },
    ],
    wrongAnswers: [
      { id: WA_1, subjectId: "matematik", topicId: "temel-kavramlar", photoPath: "wrong-answers/a/one.jpg", source: "Deneme 3", difficulty: "zor", mistakeReason: "islem_hatasi", correctReasoning: "Önce parantez içi çözülür.", tags: ["sayilar", "dikkat"], status: "acik", consecutiveCorrect: 0, examId: null, createdAt: "2025-02-12T10:00:00.000Z", updatedAt: "2025-02-12T10:00:00.000Z" },
      { id: WA_2, subjectId: "turkce", topicId: "paragraf", photoPath: null, source: null, difficulty: "orta", mistakeReason: "konu_eksigi", correctReasoning: "Ana fikir son cümlededir.", tags: [], status: "cozuldu", consecutiveCorrect: 2, examId: null, createdAt: "2025-02-13T10:00:00.000Z", updatedAt: "2025-03-01T10:00:00.000Z" },
    ],
    srItems: [
      { id: SR_1, refType: "konu", topicId: "temel-kavramlar", wrongAnswerId: null, currentStep: 3, nextReviewDate: "2025-03-15", status: "aktif", lapseCount: 1, createdAt: "2025-02-10T08:05:00.000Z" },
      { id: SR_2, refType: "yanlis", topicId: null, wrongAnswerId: WA_1, currentStep: 1, nextReviewDate: "2025-03-25", status: "aktif", lapseCount: 0, createdAt: "2025-02-12T10:01:00.000Z" },
      { id: SR_3, refType: "konu", topicId: "paragraf", wrongAnswerId: null, currentStep: 30, nextReviewDate: "2025-03-01", status: "kalici", lapseCount: 0, createdAt: "2025-02-11T09:05:00.000Z" },
    ],
    srReviews: [
      { id: REV[0], srItemId: SR_1, reviewedAt: "2025-02-11T07:00:00.000Z", result: "hatirladim", stepBefore: 1, stepAfter: 3 },
      { id: REV[1], srItemId: SR_1, reviewedAt: "2025-02-14T07:00:00.000Z", result: "unuttum", stepBefore: 3, stepAfter: 1 },
    ],
  };
}

function seedB(): Record<string, unknown> {
  return {
    studySessions: [
      { id: SS_B, date: "2025-03-18", subjectId: "tarih", topicId: "osmanli-kurulus", taskId: null, questionCount: 5, correct: 5, wrong: 0, blank: 0, durationMin: 10, source: null, createdAt: "2025-03-18T12:00:00.000Z" },
    ],
  };
}

const SEEDED_IDS: ReadonlySet<string> = new Set([GOLDEN_USER_A, GOLDEN_USER_B, TASK_1, TASK_2, WA_1, WA_2, SR_1, SR_2, SR_3, ...SS, ...REV, SS_B]);

function collectSeedStrings(value: unknown, dates: Set<string>, instants: Set<number>): void {
  if (typeof value === "string") {
    if (DATE_RE.test(value)) dates.add(value);
    else if (TIMESTAMP_RE.test(value)) instants.add(Date.parse(value));
  } else if (Array.isArray(value)) {
    for (const v of value) collectSeedStrings(v, dates, instants);
  } else if (value !== null && typeof value === "object") {
    for (const v of Object.values(value)) collectSeedStrings(v, dates, instants);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$/;
const DAY_MS = 86_400_000;

export interface Normalizer {
  value(input: unknown): unknown;
}

/** One normalizer per capture: generated-id numbering is stable across every exchange of the capture. */
export function createNormalizer(clock: Date, seededIds: ReadonlySet<string>, seededDates: ReadonlySet<string>, seededInstants: ReadonlySet<number>): Normalizer {
  const generated = new Map<string, string>();
  const clockDay = Date.parse(clock.toISOString().slice(0, 10));
  const leaf = (s: string): string => {
    if (UUID_RE.test(s)) {
      const lower = s.toLowerCase();
      if (seededIds.has(lower)) return s;
      let token = generated.get(lower);
      if (!token) {
        token = `<generated-id:${generated.size + 1}>`;
        generated.set(lower, token);
      }
      return token;
    }
    if (TIMESTAMP_RE.test(s)) return seededInstants.has(Date.parse(s)) ? s : "<timestamp>";
    if (DATE_RE.test(s) && !seededDates.has(s) && s !== GOLDEN_TODAY) {
      const day = Date.parse(s);
      if (Number.isFinite(day) && Math.abs(day - clockDay) <= 60 * DAY_MS) return "<clock-date>";
    }
    return s;
  };
  const walk = (input: unknown): unknown => {
    if (typeof input === "string") return leaf(input);
    if (Array.isArray(input)) return input.map(walk);
    if (input !== null && typeof input === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input)) out[k] = walk(v);
      return out;
    }
    return input;
  };
  return { value: walk };
}

/** The response SHAPE: object key sets (sorted), array element shapes, JSON value kinds. */
export function shapeOf(input: unknown): unknown {
  if (input === null) return "null";
  if (Array.isArray(input)) {
    const shapes: unknown[] = [];
    const seen = new Set<string>();
    for (const v of input) {
      const s = shapeOf(v);
      const key = JSON.stringify(s);
      if (!seen.has(key)) {
        seen.add(key);
        shapes.push(s);
      }
    }
    return { array: shapes };
  }
  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(input as object).sort()) out[k] = shapeOf((input as Record<string, unknown>)[k]);
    return out;
  }
  return typeof input;
}

function normalizeErrorAndCausal(body: unknown, mode: CapturedExchange["mode"]): unknown {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return body;
  const out: Record<string, unknown> = { ...(body as Record<string, unknown>) };
  // value mode only: a shape-mode capture keeps the causal token's own shape (stream + streamSequence kinds)
  if ("causal" in out && mode === "value") out.causal = "<causal>";
  const error = out.error;
  if (error !== null && typeof error === "object" && !Array.isArray(error)) {
    const e: Record<string, unknown> = { ...(error as Record<string, unknown>) };
    if ("timestamp" in e) e.timestamp = "<error-timestamp>";
    if ("requestId" in e) e.requestId = "<error-request-id>";
    out.error = e;
  }
  return out;
}

const SEEDED_LEARNERS = new Set([GOLDEN_USER_A, GOLDEN_USER_B]);

function restrictCrossLearnerList(name: string, body: unknown): unknown {
  if (name === "internal.cron.candidates" && body && typeof body === "object") {
    const b = body as { priorityUserIds?: unknown };
    if (Array.isArray(b.priorityUserIds)) return { ...b, priorityUserIds: b.priorityUserIds.filter((u) => SEEDED_LEARNERS.has(String(u))) };
  }
  if (name === "internal.learner-state-evidence" && body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const out: Record<string, unknown> = { ...b };
    for (const [k, v] of Object.entries(b)) {
      if (Array.isArray(v)) out[k] = v.filter((e) => e && typeof e === "object" && SEEDED_LEARNERS.has(String((e as { userId?: unknown }).userId)));
    }
    return out;
  }
  return body;
}

// ---------------------------------------------------------------------------------------------------------------------
// The app under capture
// ---------------------------------------------------------------------------------------------------------------------

/** The unmodified progress-api app on the given database, with the golden's synthetic users and workloads. */
export function createGoldenProgressApp(sql: postgres.Sql): ProgressAppInstance {
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN_A, { sub: GOLDEN_USER_A, role: "authenticated" });
  verifier.registerMockToken(TOKEN_B, { sub: GOLDEN_USER_B, role: "authenticated" });
  return createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w7b-golden", serviceAuthCallersJson: JSON.stringify(CRED) },
    verifier,
    repositories: createPostgresProgressRepositories(sql),
  });
}

interface Step {
  readonly name: string;
  readonly method: CapturedExchange["method"];
  readonly path: string;
  readonly mode: CapturedExchange["mode"];
  readonly auth: { readonly user: "A" | "B" } | { readonly caller: keyof typeof CRED } | "none";
  readonly body?: unknown;
}

const user = (u: "A" | "B") => ({ user: u }) as const;
const caller = (c: keyof typeof CRED) => ({ caller: c }) as const;

function readSteps(): Step[] {
  const q = (p: string) => p;
  const T = GOLDEN_TODAY;
  return [
    { name: "progress.overview", method: "GET", path: "/v1/progress/overview", mode: "value", auth: user("A") },
    { name: "progress.topics", method: "GET", path: "/v1/progress/topics", mode: "value", auth: user("A") },
    { name: "progress.topics.byId", method: "GET", path: "/v1/progress/topics/temel-kavramlar", mode: "value", auth: user("A") },
    { name: "progress.topics.byId.notFound", method: "GET", path: "/v1/progress/topics/olmayan-konu", mode: "value", auth: user("A") },
    { name: "progress.export", method: "GET", path: "/v1/progress/export", mode: "value", auth: user("A") },
    { name: "reviews.active-topic-ids", method: "GET", path: "/v1/reviews/active-topic-ids", mode: "value", auth: user("A") },
    { name: "reviews.due", method: "GET", path: q(`/v1/reviews/due?today=${T}`), mode: "value", auth: user("A") },
    { name: "study-sessions.list", method: "GET", path: "/v1/study-sessions", mode: "value", auth: user("A") },
    { name: "study-sessions.list.byDate", method: "GET", path: "/v1/study-sessions?date=2025-02-11", mode: "value", auth: user("A") },
    { name: "study-sessions.list.byTask", method: "GET", path: `/v1/study-sessions?taskId=${TASK_1}&limit=5`, mode: "value", auth: user("A") },
    { name: "study-sessions.task-total", method: "GET", path: `/v1/study-sessions/tasks/${TASK_1}/total-questions`, mode: "value", auth: user("A") },
    { name: "study-sessions.batch-task-totals", method: "POST", path: "/v1/study-sessions/tasks/batch-total-questions", mode: "value", auth: user("A"), body: { taskIds: [TASK_1, TASK_2] } },
    { name: "wrong-answers.list", method: "GET", path: "/v1/wrong-answers", mode: "value", auth: user("A") },
    { name: "wrong-answers.list.byStatus", method: "GET", path: "/v1/wrong-answers?status=acik", mode: "value", auth: user("A") },
    { name: "wrong-answers.list.byIds", method: "GET", path: `/v1/wrong-answers?ids=${WA_2},${WA_1}`, mode: "value", auth: user("A") },
    { name: "wrong-answers.byId", method: "GET", path: `/v1/wrong-answers/${WA_1}`, mode: "value", auth: user("A") },
    { name: "wrong-answers.byId.notFound", method: "GET", path: `/v1/wrong-answers/${id("7e000000", 0xff)}`, mode: "value", auth: user("A") },
    { name: "internal.study-daily-activity", method: "GET", path: `/v1/internal/progress/study-daily-activity?userId=${GOLDEN_USER_A}&through=${T}`, mode: "value", auth: caller("core") },
    { name: "internal.day-session-totals", method: "GET", path: `/v1/internal/progress/day-session-totals?userId=${GOLDEN_USER_A}&date=2025-02-11`, mode: "value", auth: caller("core") },
    { name: "internal.ai-context", method: "GET", path: `/v1/internal/progress/ai-context?userId=${GOLDEN_USER_A}&today=${T}`, mode: "value", auth: caller("core") },
    { name: "internal.cron.sr-debt", method: "GET", path: `/v1/internal/progress/cron/sr-debt?userId=${GOLDEN_USER_A}&today=${T}`, mode: "value", auth: caller("core") },
    { name: "internal.cron.insight-inputs", method: "GET", path: `/v1/internal/progress/cron/insight-inputs?userId=${GOLDEN_USER_A}&today=${T}`, mode: "value", auth: caller("core") },
    { name: "internal.cron.candidates", method: "GET", path: `/v1/internal/progress/cron/candidates?today=${T}`, mode: "value", auth: caller("core") },
    { name: "internal.tasks.batch-total-questions", method: "POST", path: "/v1/internal/progress/tasks/batch-total-questions", mode: "value", auth: caller("planner-api"), body: { userId: GOLDEN_USER_A, taskIds: [TASK_2, TASK_1] } },
    { name: "internal.study-sessions.snapshot", method: "GET", path: `/v1/internal/progress/study-sessions/snapshot?userId=${GOLDEN_USER_A}&limit=2`, mode: "value", auth: caller("read-api") },
    { name: "internal.study-sessions.snapshot.denied", method: "GET", path: `/v1/internal/progress/study-sessions/snapshot?userId=${GOLDEN_USER_A}`, mode: "value", auth: caller("core") },
    { name: "internal.review-items.snapshot", method: "GET", path: `/v1/internal/progress/review-items/snapshot?userId=${GOLDEN_USER_A}`, mode: "value", auth: caller("read-api") },
    { name: "internal.learner-state-evidence", method: "GET", path: "/v1/internal/progress/learner-state-evidence?limit=500", mode: "value", auth: caller("platform-preparation") },
  ];
}

function mutationSteps(): Step[] {
  return [
    { name: "mutate.topics.complete", method: "POST", path: "/v1/progress/topics/paragraf/complete", mode: "shape", auth: user("A") },
    { name: "mutate.reviews.submit", method: "POST", path: "/v1/reviews/submit", mode: "shape", auth: user("A"), body: { srItemId: SR_1, result: "kismen" } },
    { name: "mutate.study-sessions.create", method: "POST", path: "/v1/study-sessions", mode: "shape", auth: user("A"), body: { subjectId: "matematik", topicId: "temel-kavramlar", taskId: TASK_2, questionCount: 6, correct: 4, wrong: 1, blank: 1, durationMin: 9, source: "Golden", date: "2025-03-19" } },
    { name: "mutate.study-sessions.update", method: "PUT", path: `/v1/study-sessions/${SS[1]}`, mode: "shape", auth: user("A"), body: { subjectId: "matematik", topicId: "temel-kavramlar", taskId: TASK_1, questionCount: 11, correct: 9, wrong: 1, blank: 1, durationMin: 12, source: null } },
    { name: "mutate.study-sessions.delete", method: "DELETE", path: `/v1/study-sessions/${SS[3]}`, mode: "shape", auth: user("A") },
    { name: "mutate.wrong-answers.create", method: "POST", path: "/v1/wrong-answers", mode: "shape", auth: user("A"), body: { subjectId: "turkce", topicId: "paragraf", source: "Golden", difficulty: "kolay", mistakeReason: "dikkat", correctReasoning: "Soru kökünü oku.", tags: ["golden"] } },
    { name: "mutate.wrong-answers.update", method: "PUT", path: `/v1/wrong-answers/${WA_2}`, mode: "shape", auth: user("A"), body: { subjectId: "turkce", topicId: "paragraf", source: null, difficulty: "orta", mistakeReason: "konu_eksigi", correctReasoning: "Ana fikir ilk cümlededir.", tags: ["paragraf"] } },
    { name: "mutate.wrong-answers.delete", method: "DELETE", path: `/v1/wrong-answers/${WA_1}`, mode: "shape", auth: user("A") },
    { name: "mutate.cron.mastery", method: "POST", path: "/v1/internal/progress/cron/mastery", mode: "shape", auth: caller("core"), body: { userId: GOLDEN_USER_A } },
  ];
}

function headersFor(auth: Step["auth"]): Record<string, string> {
  const base = { "Content-Type": "application/json" };
  if (auth === "none") return base;
  if ("user" in auth) return { ...base, Authorization: `Bearer ${auth.user === "A" ? TOKEN_A : TOKEN_B}` };
  return createServiceAuthHeaders({ callerId: auth.caller, credential: CRED[auth.caller] }, base);
}

async function exchange(baseUrl: string, step: Step): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${baseUrl}${step.path}`, {
    method: step.method,
    headers: headersFor(step.auth),
    body: step.body === undefined ? undefined : JSON.stringify(step.body),
  });
  const text = await res.text();
  return { status: res.status, body: text.length === 0 ? null : JSON.parse(text) };
}

/**
 * Seeds the golden dataset through `PUT /v1/progress/import` on a FRESH progress database served at `baseUrl`, then
 * captures every exchange. The database must hold no rows of the two seeded learners (the test creates it).
 */
export async function seedAndCaptureLegacyReads(baseUrl: string, clock: Date = new Date()): Promise<GoldenCapture> {
  const seeds: Step[] = [
    { name: "seed.import.A", method: "PUT", path: "/v1/progress/import", mode: "value", auth: user("A"), body: seedA() },
    { name: "seed.import.B", method: "PUT", path: "/v1/progress/import", mode: "value", auth: user("B"), body: seedB() },
  ];
  const seededDates = new Set<string>();
  const seededInstants = new Set<number>();
  collectSeedStrings([seedA(), seedB()], seededDates, seededInstants);
  const normalizer = createNormalizer(clock, SEEDED_IDS, seededDates, seededInstants);

  const exchanges: CapturedExchange[] = [];
  for (const step of [...seeds, ...readSteps(), ...mutationSteps()]) {
    const { status, body } = await exchange(baseUrl, step);
    const restricted = restrictCrossLearnerList(step.name, normalizeErrorAndCausal(body, step.mode));
    const normalized = step.mode === "shape" ? shapeOf(restricted) : normalizer.value(restricted);
    exchanges.push({ name: step.name, method: step.method, path: step.path, mode: step.mode, status, body: normalized });
  }
  return { formatVersion: GOLDEN_FORMAT_VERSION, today: GOLDEN_TODAY, normalization: GOLDEN_NORMALIZATION_LIST, exchanges };
}

/** Field-level differences between two captures (empty = identical). Paths are `exchangeName.json.path`. */
export function diffCaptures(expected: GoldenCapture, actual: GoldenCapture): string[] {
  const out: string[] = [];
  const walk = (path: string, e: unknown, a: unknown): void => {
    if (out.length >= 50) return;
    if (Array.isArray(e) || Array.isArray(a)) {
      if (!Array.isArray(e) || !Array.isArray(a)) {
        out.push(`${path}: ${JSON.stringify(e)} != ${JSON.stringify(a)}`);
        return;
      }
      if (e.length !== a.length) out.push(`${path}: length ${e.length} != ${a.length}`);
      for (let i = 0; i < Math.min(e.length, a.length); i++) walk(`${path}[${i}]`, e[i], a[i]);
      return;
    }
    if (e !== null && a !== null && typeof e === "object" && typeof a === "object") {
      const keys = new Set([...Object.keys(e as object), ...Object.keys(a as object)]);
      for (const k of [...keys].sort()) walk(`${path}.${k}`, (e as Record<string, unknown>)[k], (a as Record<string, unknown>)[k]);
      return;
    }
    if (!Object.is(e, a)) out.push(`${path}: ${JSON.stringify(e)} != ${JSON.stringify(a)}`);
  };
  walk("$meta", { formatVersion: expected.formatVersion, today: expected.today, normalization: expected.normalization }, {
    formatVersion: actual.formatVersion,
    today: actual.today,
    normalization: actual.normalization,
  });
  const names = (c: GoldenCapture) => c.exchanges.map((x) => x.name);
  walk("$order", names(expected), names(actual));
  const byName = new Map(actual.exchanges.map((x) => [x.name, x]));
  for (const ex of expected.exchanges) {
    const ac = byName.get(ex.name);
    if (!ac) continue;
    walk(ex.name, { method: ex.method, path: ex.path, mode: ex.mode, status: ex.status, body: ex.body }, {
      method: ac.method,
      path: ac.path,
      mode: ac.mode,
      status: ac.status,
      body: ac.body,
    });
  }
  return out;
}
