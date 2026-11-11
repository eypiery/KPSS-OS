/**
 * W4-K — the composed Read API runtime end to end, over the real W4-B/W4-I/W4-J code: a `study.session.changed` v1 event
 * on the backbone → consumed into L4 (buffered: the learner is WARMING) → listed as waiting → historically bootstrapped
 * through the three owner clients over HTTP (local stand-in owners) → baseline attached and the buffered tail drained →
 * later events apply live. Also drives the same flow through the continuous runner loop.
 *
 * W4-L — the same runtime binds the Planner day stream beside it: a `planner.day.changed` v1 event is buffered for a WARMING
 * learner, the learner's planner state is bootstrapped from a local Planner stand-in owner over HTTP (the spec §2.2 route,
 * paginated), the buffered day drains and later day events apply live — alongside the study sessions, through the same
 * backbone pass, and unattended through the runner loop with both bootstrap targets.
 *
 * W4-M — the THIRD source: an `assessment.exam.changed` v1 event is buffered for a WARMING learner, the learner's live exams
 * are bootstrapped from a local Exams stand-in owner over HTTP (the spec §2.2 route, paginated, snapshot order), the buffered
 * tail drains (a tombstone included) and later exam events apply live — next to the other two sources, through the same
 * backbone pass, and unattended through the runner loop with all three bootstrap targets.
 *
 * W4-N — the FOURTH and FIFTH sources: a `review.item.changed` v1 event (and a tombstone) is buffered for a WARMING learner and
 * the learner's live review items are bootstrapped from the SAME Progress stand-in owner over its second route (the review-item
 * snapshot, paginated, due-date order, the Progress pair credential); an `insight.changed` v1 event is buffered and the learner's
 * insights (every status) are bootstrapped from a local Analytics stand-in owner. Each tail drains and later events apply live —
 * next to the other three sources, through the same backbone pass, and unattended through the runner loop with all five
 * bootstrap targets.
 *
 * W4-O — the Preparation-scope repair: a learner whose sources were attached BEFORE the LearnerHome scope cache existed (no
 * `learner_home_preparations` row, every source LIVE) is on no source's warming list, yet the runner's sixth duty lists it,
 * re-resolves its scope through the owners and the read model then serves it like any freshly bootstrapped learner.
 */

import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createEnrichedEventEnvelope,
  validateAssessmentExamChangedEvent,
  validateInsightChangedEvent,
  validatePlannerDayChangedEvent,
  validateReviewItemChangedEvent,
  type AssessmentExamLiveState,
  type AssessmentExamState,
  type InsightLiveState,
  type PlannerDayState,
  type ReviewItemLiveState,
  type ReviewItemState,
} from "@kpss/contracts";
import { composeReadApiRuntime, PREPARATION_SCOPE_REPAIR_DUTY, READ_API_CONSUMER_NAME, RUNTIME_SOURCE_NAMES, type ReadApiRuntime } from "../runtime/composition.js";
import { runProjectionLoop } from "../runtime/projection-runner.js";
import { LEARNER_HOME_PROJECTION, STUDY_SESSIONS_SOURCE_NAME } from "../projection/study-session-source.js";
import { readLearnerHome } from "../projection/learner-home-read-model.js";
import { PLANNER_DAYS_SOURCE_NAME } from "../projection/planner-days-source.js";
import { ASSESSMENT_EXAMS_SOURCE_NAME } from "../projection/assessment-exams-source.js";
import { PROGRESS_REVIEW_ITEMS_SOURCE_NAME } from "../projection/progress-review-items-source.js";
import { ANALYTICS_INSIGHTS_SOURCE_NAME } from "../projection/analytics-insights-source.js";
import { EXAMS_SNAPSHOT_PATH } from "../sources/exams-snapshot-client.js";
import { INSIGHTS_SNAPSHOT_PATH } from "../sources/insights-snapshot-client.js";
import { REVIEW_ITEM_SNAPSHOT_PATH } from "../sources/review-item-snapshot-client.js";
import { PLANNER_SNAPSHOT_PATH } from "../sources/planner-snapshot-client.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../sources/preparation-baseline-client.js";
import { PROGRESS_SNAPSHOT_PATH } from "../sources/progress-snapshot-client.js";
import { json, startTestOwner, type TestOwner } from "./source-test-server.js";
import { createTestBackboneDatabase, createTestL4Database, type TestDb } from "./test-db.js";
import { hasReceipt, publish } from "./test-support.js";

const PREP = "00000000-0000-4000-8000-0000000f0002";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };

let l4: TestDb;
let backbone: TestDb;
let platform: TestOwner;
let progress: TestOwner;
let planner: TestOwner;
let exams: TestOwner;
let analytics: TestOwner;
/** The stand-in owners' pair credentials: the review-item route is served by the Progress owner under the Progress one. */
const PROGRESS_CREDENTIAL = "w4k-test-progress-credential-0001";
const ANALYTICS_CREDENTIAL = "w4n-test-analytics-credential-0001";
/** What the stand-in owners answer, per learner. */
const owners = new Map<
  string,
  {
    eligible: boolean;
    snapshotSequence: number;
    sessions: string[];
    planner?: { snapshotSequence: number; days: PlannerDayState[] };
    exams?: { snapshotSequence: number; exams: AssessmentExamLiveState[] };
    reviewItems?: { snapshotSequence: number; items: ReviewItemLiveState[] };
    insights?: { snapshotSequence: number; insights: InsightLiveState[] };
  }
>();

function session(id: string) {
  return { studySessionId: id, date: "2026-09-07", subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 10, correct: 7, wrong: 2, blank: 1, durationMin: 25 };
}

function changedEvent(userId: string, sequence: number, sessionId: string): Record<string, unknown> {
  return createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "study.session.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4k-e2e",
    producer: "progress-api",
    payload: { userId, deleted: false, ...session(sessionId) },
    aggregateType: "learner_study_sessions",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4k-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
}

function task(taskId: string, sortOrder: number, status: "bekliyor" | "tamamlandi" = "bekliyor") {
  return { taskId, type: "konu_calisma" as const, status, title: `Görev ${sortOrder + 1} — paragraf`, subjectKey: "turkce", topicKey: null, targetQuestions: 20, carried: false, sortOrder };
}

function plannerDay(userId: string, programDayId: string, date: string, tasks: PlannerDayState["tasks"], closed = false): PlannerDayState {
  return { userId, programDayId, date, dayNumber: Number(date.slice(-2)), phase: "temel", isBuffer: false, isRestDay: false, isExamDay: false, closed, tasks };
}

function plannerEvent(userId: string, sequence: number, day: PlannerDayState): Record<string, unknown> {
  const event = createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "planner.day.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4l-e2e",
    producer: "kpss-planner-api",
    payload: day,
    aggregateType: "learner_planner_days",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4l-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
  expect(validatePlannerDayChangedEvent(event)).toBe(true); // the stand-in producer emits exactly the contract's event
  return event;
}

function liveExam(userId: string, examId: string, date: string, createdAt: string, results: Array<[string, number]>): AssessmentExamLiveState {
  return {
    userId,
    examId,
    deleted: false,
    date,
    createdAt,
    type: "genel_deneme",
    totalQuestions: 120,
    subjectResults: results.map(([subjectId, net]) => ({ subjectId, correct: 20, wrong: 4, blank: 6, net })),
  };
}

function examEvent(userId: string, sequence: number, state: AssessmentExamState): Record<string, unknown> {
  const event = createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "assessment.exam.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4m-e2e",
    producer: "kpss-exams-api",
    payload: state,
    aggregateType: "learner_exams",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4m-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
  expect(validateAssessmentExamChangedEvent(event)).toBe(true); // the stand-in producer emits exactly the contract's event
  return event;
}

function reviewItem(userId: string, reviewItemId: string, nextReviewDate: string, over: Partial<ReviewItemLiveState> = {}): ReviewItemLiveState {
  return { userId, reviewItemId, deleted: false, refType: "yanlis", topicId: "tr-paragraf", wrongAnswerId: null, currentStep: 1, nextReviewDate, status: "aktif", lapseCount: 0, ...over };
}

function reviewItemEvent(userId: string, sequence: number, state: ReviewItemState): Record<string, unknown> {
  const event = createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "review.item.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4n-e2e",
    producer: "kpss-progress-api",
    payload: state,
    aggregateType: "learner_review_items",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4n-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
  expect(validateReviewItemChangedEvent(event)).toBe(true); // the stand-in producer emits exactly the contract's event
  return event;
}

function insightState(userId: string, insightId: string, createdAt: string, over: Partial<InsightLiveState> = {}): InsightLiveState {
  return {
    userId,
    insightId,
    deleted: false,
    type: "tekrar_birikimi",
    severity: "uyari",
    status: "aktif",
    title: "Tekrarlar birikiyor",
    body: "Bugün vadesi gelen tekrarlar var.",
    subjectId: null,
    topicId: null,
    createdAt,
    ...over,
  };
}

function insightEvent(userId: string, sequence: number, state: InsightLiveState): Record<string, unknown> {
  const event = createEnrichedEventEnvelope({
    eventId: randomUUID(),
    type: "insight.changed" as never,
    version: "1.0.0",
    occurredAt: "2026-09-08T09:00:00.000Z",
    traceId: "w4n-e2e",
    producer: "kpss-analytics-api",
    payload: state,
    aggregateType: "learner_insights",
    aggregateId: userId,
    aggregateVersion: sequence,
    correlationId: "w4n-corr",
    causationId: null,
  } as never) as unknown as Record<string, unknown>;
  expect(validateInsightChangedEvent(event)).toBe(true); // the stand-in producer emits exactly the contract's event
  return event;
}

/** The contract's snapshot order, written out for the stand-in: date DESC, createdAt DESC (all `…Z`, same width here), examId ASC. */
function snapshotOrder(a: AssessmentExamLiveState, b: AssessmentExamLiveState): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.examId < b.examId ? -1 : 1;
}

beforeAll(async () => {
  l4 = await createTestL4Database();
  backbone = await createTestBackboneDatabase();
  platform = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    const known = owners.get(userId);
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) {
      if (known?.eligible) return json(res, 200, { userId, eligible: true });
      // the owner's typed "not eligible" answer (409 CONFLICT), exactly as the Account client's contract expects
      return json(res, 409, { code: "MATERIALIZATION_NOT_ELIGIBLE", category: "CONFLICT", message: "owner message", requestId: "req-1", timestamp: "2026-01-01T00:00:00Z" });
    }
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });
  // the Progress stand-in serves BOTH of its snapshot routes (W4-N: the review-item one is a second route of the same owner)
  progress = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    const known = owners.get(userId);
    if (url.pathname === REVIEW_ITEM_SNAPSHOT_PATH) {
      // ONE item per page (opaque cursor = the next index), nextReviewDate ASC then id ASC, W on every page
      const reviews = known?.reviewItems;
      if (!reviews) return json(res, 500, {});
      const index = Number(url.searchParams.get("cursor")?.replace("review-cursor-", "") ?? "0");
      const ordered = [...reviews.items].sort((a, b) => (a.nextReviewDate !== b.nextReviewDate ? a.nextReviewDate.localeCompare(b.nextReviewDate) : a.reviewItemId.localeCompare(b.reviewItemId)));
      const next = index + 1 < ordered.length ? `review-cursor-${index + 1}` : null;
      return json(res, 200, { userId, streamSequence: reviews.snapshotSequence, reviewItems: ordered.slice(index, index + 1), nextCursor: next });
    }
    if (url.pathname !== PROGRESS_SNAPSHOT_PATH || !known) return json(res, 500, {});
    return json(res, 200, { userId, streamSequence: known.snapshotSequence, items: known.sessions.map(session), nextCursor: null });
  });
  // the Planner stand-in: spec §2.2 route, ONE day per page (opaque cursor = the next index), ascending date, W on every page
  planner = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    const known = owners.get(userId)?.planner;
    if (url.pathname !== PLANNER_SNAPSHOT_PATH || !known) return json(res, 500, {});
    const index = Number(url.searchParams.get("cursor")?.replace("opaque-", "") ?? "0");
    const days = [...known.days].sort((a, b) => a.date.localeCompare(b.date));
    const next = index + 1 < days.length ? `opaque-${index + 1}` : null;
    return json(res, 200, { userId, streamSequence: known.snapshotSequence, days: days.slice(index, index + 1), nextCursor: next });
  });
  // the Exams stand-in: spec §2.2 route, ONE exam per page (opaque cursor = the next index), snapshot order, W on every page
  exams = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    const known = owners.get(userId)?.exams;
    if (url.pathname !== EXAMS_SNAPSHOT_PATH || !known) return json(res, 500, {});
    const index = Number(url.searchParams.get("cursor")?.replace("exam-cursor-", "") ?? "0");
    const ordered = [...known.exams].sort(snapshotOrder);
    const next = index + 1 < ordered.length ? `exam-cursor-${index + 1}` : null;
    return json(res, 200, { userId, streamSequence: known.snapshotSequence, exams: ordered.slice(index, index + 1), nextCursor: next });
  });
  // the Analytics stand-in: the insight snapshot route, ONE insight per page, createdAt DESC then id ASC, W on every page
  analytics = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    const known = owners.get(userId)?.insights;
    if (url.pathname !== INSIGHTS_SNAPSHOT_PATH || !known) return json(res, 500, {});
    const index = Number(url.searchParams.get("cursor")?.replace("insight-cursor-", "") ?? "0");
    const ordered = [...known.insights].sort((a, b) => (a.createdAt !== b.createdAt ? b.createdAt.localeCompare(a.createdAt) : a.insightId.localeCompare(b.insightId)));
    const next = index + 1 < ordered.length ? `insight-cursor-${index + 1}` : null;
    return json(res, 200, { userId, streamSequence: known.snapshotSequence, insights: ordered.slice(index, index + 1), nextCursor: next });
  });
});

afterAll(async () => {
  await Promise.allSettled([platform?.close(), progress?.close(), planner?.close(), exams?.close(), analytics?.close(), l4?.close(), backbone?.close()]);
});

function runtime(): ReadApiRuntime {
  return composeReadApiRuntime({
    l4: l4.sql,
    backbone: backbone.sql,
    platform: { baseUrl: platform.baseUrl, credential: "w4k-test-platform-credential-0001", ...SOURCE_CONFIG },
    progress: { baseUrl: progress.baseUrl, credential: PROGRESS_CREDENTIAL, ...SOURCE_CONFIG },
    planner: { baseUrl: planner.baseUrl, credential: "w4l-test-planner-credential-0001", ...SOURCE_CONFIG },
    exams: { baseUrl: exams.baseUrl, credential: "w4m-test-exams-credential-0001", ...SOURCE_CONFIG },
    analytics: { baseUrl: analytics.baseUrl, credential: ANALYTICS_CREDENTIAL, ...SOURCE_CONFIG },
    batchSize: 50,
  });
}

async function sessionsOf(userId: string): Promise<string[]> {
  const rows = await l4.sql`
    SELECT session_id FROM learner_home_study_sessions
    WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid
    ORDER BY session_id
  `;
  return rows.map((r) => String(r.session_id));
}

async function streamOf(userId: string, sourceName: string = STUDY_SESSIONS_SOURCE_NAME): Promise<{ state: string; lastApplied: number } | null> {
  const rows = await l4.sql`
    SELECT stream_state, last_applied_sequence FROM projection_checkpoints
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND projection_version = ${LEARNER_HOME_PROJECTION.version}
      AND source_name = ${sourceName} AND source_stream = ${userId}
  `;
  return rows[0] ? { state: String(rows[0].stream_state), lastApplied: Number(rows[0].last_applied_sequence) } : null;
}

/** The learner's projected planner state: `date[closed]: taskId=status, …` per day, ascending. */
async function plannerOf(userId: string): Promise<string[]> {
  const days = await l4.sql`
    SELECT program_day_id, to_char(day_date, 'YYYY-MM-DD') AS d, closed FROM learner_home_planner_days
    WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid ORDER BY day_date
  `;
  const out: string[] = [];
  for (const day of days) {
    const tasks = await l4.sql`
      SELECT task_id, status FROM learner_home_planner_tasks
      WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid AND program_day_id = ${String(day.program_day_id)}::uuid
      ORDER BY sort_order, task_id
    `;
    out.push(`${String(day.d)}${day.closed ? "[closed]" : ""}: ${tasks.map((t) => `${String(t.task_id).slice(-2)}=${String(t.status)}`).join(", ")}`);
  }
  return out;
}

/** The learner's projected exams, newest first: `examId-tail date: subject=net, …` (SQL renderings, store key order). */
async function examsOf(userId: string): Promise<string[]> {
  const rows = await l4.sql`
    SELECT exam_id, to_char(exam_date, 'YYYY-MM-DD') AS d FROM learner_home_exams
    WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid
    ORDER BY exam_date DESC, exam_created_at DESC, exam_id
  `;
  const out: string[] = [];
  for (const row of rows) {
    const results = await l4.sql`
      SELECT subject_id, net::text AS net FROM learner_home_exam_subject_results
      WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid AND exam_id = ${String(row.exam_id)}::uuid
      ORDER BY subject_id
    `;
    out.push(`${String(row.exam_id).slice(-2)} ${String(row.d)}: ${results.map((r) => `${String(r.subject_id)}=${String(r.net)}`).join(", ")}`);
  }
  return out;
}

/** The learner's projected review items, due first: `id-tail date step/status lapses` (SQL renderings). */
async function reviewItemsOf(userId: string): Promise<string[]> {
  const rows = await l4.sql`
    SELECT review_item_id::text AS id, to_char(next_review_date, 'YYYY-MM-DD') AS d, current_step, status, lapse_count FROM learner_home_review_items
    WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid
    ORDER BY next_review_date, review_item_id
  `;
  return rows.map((r) => `${String(r.id).slice(-2)} ${String(r.d)} ${Number(r.current_step)}/${String(r.status)} ${Number(r.lapse_count)}`);
}

/** The learner's projected insights, newest first: `id-tail status "title"` (SQL renderings). */
async function insightsOf(userId: string): Promise<string[]> {
  const rows = await l4.sql`
    SELECT insight_id::text AS id, status, title FROM learner_home_insights
    WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid
    ORDER BY insight_created_at DESC, insight_id
  `;
  return rows.map((r) => `${String(r.id).slice(-2)} ${String(r.status)} "${String(r.title)}"`);
}

afterEach(() => owners.clear());

describe("W4-K composed runtime — event → warming → historical bootstrap → live", () => {
  it("buffers a new learner's first event, bootstraps the baseline over HTTP, drains the tail, then applies live", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [s1, s2, s3, s4] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()].sort();
    owners.set(userId, { eligible: true, snapshotSequence: 2, sessions: [s1, s2] });

    // 1. the first event arrives before any baseline: it is consumed, acked and BUFFERED (WARMING)
    const first = await publish(backbone.sql, changedEvent(userId, 3, s3));
    expect(await rt.projectionStats()).toMatchObject({ backbonePending: expect.any(Number) });
    expect(Number((await rt.projectionStats()).backbonePending)).toBeGreaterThanOrEqual(1);
    const pass1 = await rt.consume();
    expect(pass1.acked).toBeGreaterThanOrEqual(1);
    expect(await hasReceipt(backbone.sql, READ_API_CONSUMER_NAME, first)).toBe(true);
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(await sessionsOf(userId)).toEqual([]);

    // 2. the learner is on the work list of the bootstrap sweep
    expect(await rt.listWarmingLearners(50)).toContain(userId);

    // 3. the historical bootstrap attaches the snapshot @2 and the buffered event 3 drains in order
    const result = await rt.orchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { streamSequence: 2 }, itemCount: 2, streamState: "LIVE" });
    // W4-O: the owner's baseline answer also refreshed the learner's cached LearnerHome Preparation scope (as stated, never derived)
    const scope = await l4.sql`SELECT preparation_id::text AS p FROM learner_home_preparations WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid`;
    expect(scope.map((r) => String(r.p))).toEqual([PREP]);
    const home = await readLearnerHome(l4.sql, userId);
    expect(home).toMatchObject({ status: "ok", response: { preparationId: PREP, sources: expect.arrayContaining([{ source: STUDY_SESSIONS_SOURCE_NAME, watermark: 3, streamState: "LIVE" }]) } });
    expect(await sessionsOf(userId)).toEqual([s1, s2, s3].sort());
    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 3 });
    expect(await rt.listWarmingLearners(50)).not.toContain(userId);
    // the composed stats observe THIS projection (L4) and THIS consumer's backbone backlog (everything consumed)
    const stats = await rt.projectionStats();
    expect(stats).toMatchObject({ backbonePending: 0, backboneOldestPendingAgeSeconds: null });
    expect(Number(stats.maxAppliedSequence)).toBeGreaterThanOrEqual(3);
    expect((stats.byState as Record<string, number>).LIVE).toBeGreaterThanOrEqual(1);

    // 4. a later event applies live
    await publish(backbone.sql, changedEvent(userId, 4, s4));
    const pass2 = await rt.consume();
    expect(pass2.byOutcome).toMatchObject({ APPLIED: 1 });
    expect(await sessionsOf(userId)).toEqual([s1, s2, s3, s4].sort());
    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 4 });
  });

  it("an ineligible learner stays WARMING with nothing projected", async () => {
    const rt = runtime();
    const userId = randomUUID();
    owners.set(userId, { eligible: false, snapshotSequence: 0, sessions: [] });
    await publish(backbone.sql, changedEvent(userId, 1, randomUUID()));
    await rt.consume();
    expect(await rt.orchestrator.bootstrapLearner({ userId })).toEqual({ status: "skipped_ineligible", userId, reason: "not_eligible" });
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(await sessionsOf(userId)).toEqual([]);
  });

  it("the continuous runner loop does the same work unattended and stops promptly on abort", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [s1, s2] = [randomUUID(), randomUUID()].sort();
    owners.set(userId, { eligible: true, snapshotSequence: 1, sessions: [s1] });
    await publish(backbone.sql, changedEvent(userId, 2, s2));

    const controller = new AbortController();
    let passes = 0;
    const summary = await runProjectionLoop({
      signal: controller.signal,
      consume: async () => {
        const r = await rt.consume();
        passes += 1;
        // stop once the learner is LIVE (the sweep ran after the first, buffering pass)
        if ((await streamOf(userId))?.state === "LIVE" || passes > 20) controller.abort();
        return r;
      },
      bootstrapTargets: rt.bootstrapTargets,
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });

    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 2 });
    expect(await sessionsOf(userId)).toEqual([s1, s2].sort());
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(1);
    expect(passes).toBeLessThanOrEqual(20);
  });
});

describe("W4-L composed runtime — the Planner day stream beside the study sessions", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

  it("buffers a planner day event, bootstraps the learner's planner state (paginated) over HTTP, drains it, then applies days live — next to study sessions", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [d1, d2] = [randomUUID(), randomUUID()];
    const [t1, t2, t3, t4] = [id(0x11), id(0x12), id(0x13), id(0x14)];
    const s1 = randomUUID();
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 0,
      sessions: [],
      planner: { snapshotSequence: 2, days: [plannerDay(userId, d2, "2026-09-08", [task(t3, 0)]), plannerDay(userId, d1, "2026-09-07", [task(t1, 0), task(t2, 1)])] },
    });

    // 1. both sources' first events arrive before any baseline: consumed in ONE pass, acked and BUFFERED (both WARMING)
    await publish(backbone.sql, plannerEvent(userId, 3, plannerDay(userId, d2, "2026-09-08", [task(t3, 0, "tamamlandi"), task(t4, 1)])));
    await publish(backbone.sql, changedEvent(userId, 1, s1));
    const pass1 = await rt.consume();
    expect(pass1.byOutcome).toMatchObject({ BUFFERED_WARMING: 2 });
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(await plannerOf(userId)).toEqual([]);

    // 2. the learner waits on BOTH sources' work lists, each listed by its own source
    expect(await rt.listWarmingLearners(50, [], PLANNER_DAYS_SOURCE_NAME)).toContain(userId);
    expect(await rt.listWarmingLearners(50)).toContain(userId);
    expect(rt.bootstrapTargets.map((t) => t.source)).toEqual([
      STUDY_SESSIONS_SOURCE_NAME,
      PLANNER_DAYS_SOURCE_NAME,
      ASSESSMENT_EXAMS_SOURCE_NAME,
      PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
      ANALYTICS_INSIGHTS_SOURCE_NAME,
      PREPARATION_SCOPE_REPAIR_DUTY, // W4-O: the Preparation-scope repair rides the same sweep, after the five sources
    ]);

    // 3. the planner bootstrap attaches the two-page snapshot @2 and the buffered day event 3 drains in order
    const result = await rt.plannerOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 2 }, itemCount: 2, streamState: "LIVE" });
    expect(planner.requests.filter((r) => r.query.get("userId") === userId).map((r) => r.query.get("cursor"))).toEqual([null, "opaque-1"]);
    expect(await plannerOf(userId)).toEqual(["2026-09-07: 11=bekliyor, 12=bekliyor", "2026-09-08: 13=tamamlandi, 14=bekliyor"]);
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 3 });
    expect(await rt.listWarmingLearners(50, [], PLANNER_DAYS_SOURCE_NAME)).not.toContain(userId);
    // the study-session stream is independent: still WARMING until its own bootstrap
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(await rt.orchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", watermark: { streamSequence: 0 }, streamState: "LIVE" });
    expect(await sessionsOf(userId)).toEqual([s1]);

    // 4. a later day event applies live: day 1 is sealed and its second task removed (the day's task set is REPLACED)
    await publish(backbone.sql, plannerEvent(userId, 4, plannerDay(userId, d1, "2026-09-07", [task(t1, 0, "tamamlandi")], true)));
    const pass2 = await rt.consume();
    expect(pass2.byOutcome).toMatchObject({ APPLIED: 1 });
    expect(await plannerOf(userId)).toEqual(["2026-09-07[closed]: 11=tamamlandi", "2026-09-08: 13=tamamlandi, 14=bekliyor"]);
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 4 });

    // 5. stats are reported per source (low-cardinality source names, no identifiers) and the backlog is drained
    const stats = await rt.projectionStats();
    const bySource = stats.bySource as Record<string, Record<string, unknown>>;
    expect(Object.keys(bySource).sort()).toEqual(
      [ASSESSMENT_EXAMS_SOURCE_NAME, PLANNER_DAYS_SOURCE_NAME, STUDY_SESSIONS_SOURCE_NAME, PROGRESS_REVIEW_ITEMS_SOURCE_NAME, ANALYTICS_INSIGHTS_SOURCE_NAME].sort(),
    );
    expect(bySource[PLANNER_DAYS_SOURCE_NAME]).toMatchObject({ backbonePending: 0 });
    expect(Number(bySource[PLANNER_DAYS_SOURCE_NAME].maxAppliedSequence)).toBeGreaterThanOrEqual(4);
    expect(stats).toMatchObject({ backbonePending: 0 });
    expect(JSON.stringify(stats)).not.toContain(userId);
  });

  it("the continuous runner loop bootstraps BOTH sources of a learner unattended and stops promptly on abort", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const d1 = randomUUID();
    const [s1, s2] = [randomUUID(), randomUUID()].sort();
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 1,
      sessions: [s1],
      planner: { snapshotSequence: 0, days: [] }, // no program yet: an empty, valid snapshot
    });
    await publish(backbone.sql, changedEvent(userId, 2, s2));
    await publish(backbone.sql, plannerEvent(userId, 1, plannerDay(userId, d1, "2026-09-07", [task(id(0x21), 0)])));

    const controller = new AbortController();
    let passes = 0;
    const live = async () => (await streamOf(userId))?.state === "LIVE" && (await streamOf(userId, PLANNER_DAYS_SOURCE_NAME))?.state === "LIVE";
    const summary = await runProjectionLoop({
      signal: controller.signal,
      consume: async () => {
        const r = await rt.consume();
        passes += 1;
        if ((await live()) || passes > 20) controller.abort();
        return r;
      },
      bootstrapTargets: rt.bootstrapTargets,
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });

    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 2 });
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 1 });
    expect(await sessionsOf(userId)).toEqual([s1, s2].sort());
    expect(await plannerOf(userId)).toEqual(["2026-09-07: 21=bekliyor"]);
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(2);
    expect(passes).toBeLessThanOrEqual(20);
  });

  it("a learner the Account owner states ineligible stays WARMING on the planner source too, with nothing projected", async () => {
    const rt = runtime();
    const userId = randomUUID();
    owners.set(userId, { eligible: false, snapshotSequence: 0, sessions: [], planner: { snapshotSequence: 0, days: [] } });
    await publish(backbone.sql, plannerEvent(userId, 1, plannerDay(userId, randomUUID(), "2026-09-07", [])));
    await rt.consume();
    expect(await rt.plannerOrchestrator.bootstrapLearner({ userId })).toEqual({ status: "skipped_ineligible", userId, reason: "not_eligible" });
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await plannerOf(userId)).toEqual([]);
  });
});

describe("W4-M composed runtime — the Assessment exam stream as the third source", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

  it("buffers exam events, bootstraps the learner's exams (paginated, snapshot order) over HTTP, drains the tail with a tombstone, then applies exams live", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [e1, e2, e3] = [id(0xe1), id(0xe2), id(0xe3)];
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 0,
      sessions: [],
      exams: {
        snapshotSequence: 2,
        exams: [
          liveExam(userId, e1, "2026-09-05", "2026-09-05T10:00:00Z", [["matematik", 15.5], ["turkce", 20]]),
          liveExam(userId, e2, "2026-09-07", "2026-09-07T10:00:00Z", [["tarih", 7.25]]),
        ],
      },
    });

    // 1. the first exam events arrive before any baseline: consumed, acked and BUFFERED (WARMING)
    await publish(backbone.sql, examEvent(userId, 3, liveExam(userId, e3, "2026-09-08", "2026-09-08T18:30:00.25Z", [["cografya", 9.75]])));
    await publish(backbone.sql, examEvent(userId, 4, { userId, examId: e1, deleted: true }));
    const pass1 = await rt.consume();
    expect(pass1.byOutcome).toMatchObject({ BUFFERED_WARMING: 2 });
    expect(await streamOf(userId, ASSESSMENT_EXAMS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await examsOf(userId)).toEqual([]);
    expect(await rt.listWarmingLearners(50, [], ASSESSMENT_EXAMS_SOURCE_NAME)).toContain(userId);

    // 2. the exams bootstrap attaches the two-page snapshot @2 (newest exam first) and the buffered events 3 and 4 drain in order
    const result = await rt.examsOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 2 }, itemCount: 2, streamState: "LIVE" });
    const examRequests = exams.requests.filter((r) => r.query.get("userId") === userId);
    expect(examRequests.map((r) => r.query.get("cursor"))).toEqual([null, "exam-cursor-1"]);
    expect(examRequests.every((r) => r.query.get("limit") === "50" && r.headers["x-service-auth"] === "w4m-test-exams-credential-0001")).toBe(true);
    // e3 added by event 3, e1 removed by the tombstone 4
    expect(await examsOf(userId)).toEqual(["e3 2026-09-08: cografya=9.75", "e2 2026-09-07: tarih=7.25"]);
    expect(await streamOf(userId, ASSESSMENT_EXAMS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 4 });
    expect(await rt.listWarmingLearners(50, [], ASSESSMENT_EXAMS_SOURCE_NAME)).not.toContain(userId);

    // 3. a later exam event applies live: e2's results are REPLACED
    await publish(backbone.sql, examEvent(userId, 5, liveExam(userId, e2, "2026-09-07", "2026-09-07T10:00:00Z", [["tarih", 8], ["vatandaslik", -1.25]])));
    const pass2 = await rt.consume();
    expect(pass2.byOutcome).toMatchObject({ APPLIED: 1 });
    expect(await examsOf(userId)).toEqual(["e3 2026-09-08: cografya=9.75", "e2 2026-09-07: tarih=8.00, vatandaslik=-1.25"]);
    expect(await streamOf(userId, ASSESSMENT_EXAMS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 5 });

    // 4. stats are reported for every bound source (W4-N: five; no identifiers)
    const stats = await rt.projectionStats();
    const bySource = stats.bySource as Record<string, Record<string, unknown>>;
    expect(Object.keys(bySource).sort()).toEqual(
      [ASSESSMENT_EXAMS_SOURCE_NAME, PLANNER_DAYS_SOURCE_NAME, STUDY_SESSIONS_SOURCE_NAME, PROGRESS_REVIEW_ITEMS_SOURCE_NAME, ANALYTICS_INSIGHTS_SOURCE_NAME].sort(),
    );
    expect(bySource[ASSESSMENT_EXAMS_SOURCE_NAME]).toMatchObject({ backbonePending: 0 });
    expect(Number(bySource[ASSESSMENT_EXAMS_SOURCE_NAME].maxAppliedSequence)).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(stats)).not.toContain(userId);
  });

  it("the continuous runner loop bootstraps ALL THREE sources of a learner unattended and stops promptly on abort", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [s1, s2] = [randomUUID(), randomUUID()].sort();
    const e1 = id(0xf1);
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 1,
      sessions: [s1],
      planner: { snapshotSequence: 0, days: [] },
      exams: { snapshotSequence: 0, exams: [] }, // no exams yet: an empty, valid snapshot
    });
    await publish(backbone.sql, changedEvent(userId, 2, s2));
    await publish(backbone.sql, plannerEvent(userId, 1, plannerDay(userId, randomUUID(), "2026-09-07", [task(id(0x31), 0)])));
    await publish(backbone.sql, examEvent(userId, 1, liveExam(userId, e1, "2026-09-09", "2026-09-09T07:00:00.000001Z", [["matematik", 30]])));

    const controller = new AbortController();
    let passes = 0;
    const live = async () =>
      (await streamOf(userId))?.state === "LIVE" &&
      (await streamOf(userId, PLANNER_DAYS_SOURCE_NAME))?.state === "LIVE" &&
      (await streamOf(userId, ASSESSMENT_EXAMS_SOURCE_NAME))?.state === "LIVE";
    const summary = await runProjectionLoop({
      signal: controller.signal,
      consume: async () => {
        const r = await rt.consume();
        passes += 1;
        if ((await live()) || passes > 20) controller.abort();
        return r;
      },
      bootstrapTargets: rt.bootstrapTargets,
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });

    expect(await streamOf(userId, ASSESSMENT_EXAMS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 1 });
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 1 });
    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 2 });
    expect(await examsOf(userId)).toEqual(["f1 2026-09-09: matematik=30.00"]);
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(3);
    expect(passes).toBeLessThanOrEqual(20);
  });

  it("a learner the Account owner states ineligible stays WARMING on the exams source too, with nothing projected", async () => {
    const rt = runtime();
    const userId = randomUUID();
    owners.set(userId, { eligible: false, snapshotSequence: 0, sessions: [], exams: { snapshotSequence: 0, exams: [] } });
    await publish(backbone.sql, examEvent(userId, 1, liveExam(userId, id(0xf9), "2026-09-07", "2026-09-07T10:00:00Z", [])));
    await rt.consume();
    expect(await rt.examsOrchestrator.bootstrapLearner({ userId })).toEqual({ status: "skipped_ineligible", userId, reason: "not_eligible" });
    expect(await streamOf(userId, ASSESSMENT_EXAMS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await examsOf(userId)).toEqual([]);
  });
});

describe("W4-N composed runtime — the Progress review-item and the Analytics insight streams as the fourth and fifth sources", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

  it("buffers review-item events, bootstraps the learner's live items from the Progress owner's SECOND route (paginated, due order), drains a tombstone, then applies live", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [r1, r2, r3] = [id(0xa1), id(0xa2), id(0xa3)];
    const s1 = randomUUID();
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 0,
      sessions: [s1],
      reviewItems: { snapshotSequence: 2, items: [reviewItem(userId, r2, "2026-09-10", { currentStep: 3 }), reviewItem(userId, r1, "2026-09-08")] },
    });

    // 1. the first review-item events arrive before any baseline: consumed, acked and BUFFERED (WARMING)
    await publish(backbone.sql, reviewItemEvent(userId, 3, reviewItem(userId, r3, "2026-09-09", { refType: "konu", topicId: null })));
    await publish(backbone.sql, reviewItemEvent(userId, 4, { userId, reviewItemId: r1, deleted: true }));
    await publish(backbone.sql, changedEvent(userId, 1, s1));
    const pass1 = await rt.consume();
    expect(pass1.byOutcome).toMatchObject({ BUFFERED_WARMING: 3 });
    expect(await streamOf(userId, PROGRESS_REVIEW_ITEMS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await reviewItemsOf(userId)).toEqual([]);
    expect(await rt.listWarmingLearners(50, [], PROGRESS_REVIEW_ITEMS_SOURCE_NAME)).toContain(userId);

    // 2. the review-item bootstrap attaches the two-page snapshot @2 and the buffered events 3 and 4 drain in order
    const result = await rt.reviewItemsOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 2 }, itemCount: 2, streamState: "LIVE" });
    const reviewRequests = progress.requests.filter((r) => r.query.get("userId") === userId && r.path === REVIEW_ITEM_SNAPSHOT_PATH);
    expect(reviewRequests.map((r) => r.query.get("cursor"))).toEqual([null, "review-cursor-1"]);
    // the SAME Progress destination and pair credential as the study-session snapshot, 200 items per page
    expect(reviewRequests.every((r) => r.query.get("limit") === "200" && r.headers["x-service-auth"] === PROGRESS_CREDENTIAL && r.headers["x-service-caller"] === "read-api")).toBe(true);
    // r3 added by event 3, r1 removed by the tombstone 4
    expect(await reviewItemsOf(userId)).toEqual(["a3 2026-09-09 1/aktif 0", "a2 2026-09-10 3/aktif 0"]);
    expect(await streamOf(userId, PROGRESS_REVIEW_ITEMS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 4 });
    // the study-session stream of the same learner and owner is independent: still WARMING until its own bootstrap
    expect(await streamOf(userId)).toMatchObject({ state: "WARMING" });
    expect(progress.requests.filter((r) => r.query.get("userId") === userId && r.path === PROGRESS_SNAPSHOT_PATH)).toHaveLength(0);
    expect(await rt.orchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", streamState: "LIVE" });
    expect(await sessionsOf(userId)).toEqual([s1]);

    // 3. a later event applies live: r2 is reviewed (step and due date move)
    await publish(backbone.sql, reviewItemEvent(userId, 5, reviewItem(userId, r2, "2026-09-17", { currentStep: 7, status: "kalici", lapseCount: 1 })));
    const pass2 = await rt.consume();
    expect(pass2.byOutcome).toMatchObject({ APPLIED: 1 });
    expect(await reviewItemsOf(userId)).toEqual(["a3 2026-09-09 1/aktif 0", "a2 2026-09-17 7/kalici 1"]);
    expect(await streamOf(userId, PROGRESS_REVIEW_ITEMS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 5 });
  });

  it("buffers insight events, bootstraps the learner's insights (every status, paginated, newest first) from the Analytics owner, drains, then applies a status change live", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [i1, i2, i3] = [id(0xb1), id(0xb2), id(0xb3)];
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 0,
      sessions: [],
      insights: {
        snapshotSequence: 2,
        insights: [insightState(userId, i1, "2026-09-05T08:00:00Z", { status: "arsiv", title: "Eski" }), insightState(userId, i2, "2026-09-07T08:00:00Z", { status: "okundu" })],
      },
    });

    await publish(backbone.sql, insightEvent(userId, 3, insightState(userId, i3, "2026-09-08T08:00:00Z", { type: "zayif_konu", severity: "kritik", title: "Paragraf zayıf" })));
    const pass1 = await rt.consume();
    expect(pass1.byOutcome).toMatchObject({ BUFFERED_WARMING: 1 });
    expect(await streamOf(userId, ANALYTICS_INSIGHTS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await insightsOf(userId)).toEqual([]);

    const result = await rt.insightsOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 2 }, itemCount: 2, streamState: "LIVE" });
    const insightRequests = analytics.requests.filter((r) => r.query.get("userId") === userId);
    expect(insightRequests.map((r) => r.query.get("cursor"))).toEqual([null, "insight-cursor-1"]);
    expect(insightRequests.every((r) => r.path === INSIGHTS_SNAPSHOT_PATH && r.query.get("limit") === "50" && r.headers["x-service-auth"] === ANALYTICS_CREDENTIAL)).toBe(true);
    expect(await insightsOf(userId)).toEqual(['b3 aktif "Paragraf zayıf"', 'b2 okundu "Tekrarlar birikiyor"', 'b1 arsiv "Eski"']);
    expect(await streamOf(userId, ANALYTICS_INSIGHTS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 3 });

    await publish(backbone.sql, insightEvent(userId, 4, insightState(userId, i3, "2026-09-08T08:00:00Z", { type: "zayif_konu", severity: "kritik", title: "Paragraf zayıf", status: "cozuldu" })));
    const pass2 = await rt.consume();
    expect(pass2.byOutcome).toMatchObject({ APPLIED: 1 });
    expect(await insightsOf(userId)).toEqual(['b3 cozuldu "Paragraf zayıf"', 'b2 okundu "Tekrarlar birikiyor"', 'b1 arsiv "Eski"']);

    // stats: every bound source reported, no identifiers
    const stats = await rt.projectionStats();
    const bySource = stats.bySource as Record<string, Record<string, unknown>>;
    expect(Object.keys(bySource)).toHaveLength(5);
    expect(bySource[ANALYTICS_INSIGHTS_SOURCE_NAME]).toMatchObject({ backbonePending: 0 });
    expect(Number(bySource[ANALYTICS_INSIGHTS_SOURCE_NAME].maxAppliedSequence)).toBeGreaterThanOrEqual(4);
    expect(bySource[PROGRESS_REVIEW_ITEMS_SOURCE_NAME]).toMatchObject({ backbonePending: 0 });
    expect(JSON.stringify(stats)).not.toContain(userId);
  });

  it("the continuous runner loop bootstraps ALL FIVE sources of a learner unattended and stops promptly on abort", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [s1, s2] = [randomUUID(), randomUUID()].sort();
    owners.set(userId, {
      eligible: true,
      snapshotSequence: 1,
      sessions: [s1],
      planner: { snapshotSequence: 0, days: [] },
      exams: { snapshotSequence: 0, exams: [] },
      reviewItems: { snapshotSequence: 0, items: [] }, // empty, valid snapshots
      insights: { snapshotSequence: 1, insights: [insightState(userId, id(0xc1), "2026-09-01T00:00:00Z")] },
    });
    await publish(backbone.sql, changedEvent(userId, 2, s2));
    await publish(backbone.sql, plannerEvent(userId, 1, plannerDay(userId, randomUUID(), "2026-09-07", [task(id(0x41), 0)])));
    await publish(backbone.sql, examEvent(userId, 1, liveExam(userId, id(0x42), "2026-09-09", "2026-09-09T07:00:00Z", [["matematik", 30]])));
    await publish(backbone.sql, reviewItemEvent(userId, 1, reviewItem(userId, id(0x43), "2026-09-11")));
    await publish(backbone.sql, insightEvent(userId, 2, insightState(userId, id(0xc1), "2026-09-01T00:00:00Z", { status: "okundu" })));

    const sources = [STUDY_SESSIONS_SOURCE_NAME, PLANNER_DAYS_SOURCE_NAME, ASSESSMENT_EXAMS_SOURCE_NAME, PROGRESS_REVIEW_ITEMS_SOURCE_NAME, ANALYTICS_INSIGHTS_SOURCE_NAME];
    const controller = new AbortController();
    let passes = 0;
    const live = async () => {
      for (const source of sources) if ((await streamOf(userId, source))?.state !== "LIVE") return false;
      return true;
    };
    const summary = await runProjectionLoop({
      signal: controller.signal,
      consume: async () => {
        const r = await rt.consume();
        passes += 1;
        if ((await live()) || passes > 30) controller.abort();
        return r;
      },
      bootstrapTargets: rt.bootstrapTargets,
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });

    expect(await streamOf(userId, PROGRESS_REVIEW_ITEMS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 1 });
    expect(await streamOf(userId, ANALYTICS_INSIGHTS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 2 });
    expect(await streamOf(userId, ASSESSMENT_EXAMS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 1 });
    expect(await streamOf(userId, PLANNER_DAYS_SOURCE_NAME)).toEqual({ state: "LIVE", lastApplied: 1 });
    expect(await streamOf(userId)).toEqual({ state: "LIVE", lastApplied: 2 });
    expect(await reviewItemsOf(userId)).toEqual(["43 2026-09-11 1/aktif 0"]);
    expect(await insightsOf(userId)).toEqual(['c1 okundu "Tekrarlar birikiyor"']);
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(5);
    expect(passes).toBeLessThanOrEqual(30);
  });

  it("a learner the Account owner states ineligible stays WARMING on both new sources, with nothing projected and neither owner asked", async () => {
    const rt = runtime();
    const userId = randomUUID();
    owners.set(userId, { eligible: false, snapshotSequence: 0, sessions: [], reviewItems: { snapshotSequence: 0, items: [] }, insights: { snapshotSequence: 0, insights: [] } });
    await publish(backbone.sql, reviewItemEvent(userId, 1, reviewItem(userId, id(0xd1), "2026-09-07")));
    await publish(backbone.sql, insightEvent(userId, 1, insightState(userId, id(0xd2), "2026-09-07T00:00:00Z")));
    await rt.consume();
    expect(await rt.reviewItemsOrchestrator.bootstrapLearner({ userId })).toEqual({ status: "skipped_ineligible", userId, reason: "not_eligible" });
    expect(await rt.insightsOrchestrator.bootstrapLearner({ userId })).toEqual({ status: "skipped_ineligible", userId, reason: "not_eligible" });
    expect(await streamOf(userId, PROGRESS_REVIEW_ITEMS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await streamOf(userId, ANALYTICS_INSIGHTS_SOURCE_NAME)).toMatchObject({ state: "WARMING" });
    expect(await reviewItemsOf(userId)).toEqual([]);
    expect(await insightsOf(userId)).toEqual([]);
    expect(progress.requests.filter((r) => r.query.get("userId") === userId)).toHaveLength(0);
    expect(analytics.requests.filter((r) => r.query.get("userId") === userId)).toHaveLength(0);
  });
});

describe("W4-O composed runtime — the Preparation-scope repair for learners attached before the scope cache existed", () => {
  it("an attached learner WITHOUT a cached scope is on no source's warming list, yet the runner re-resolves it and the read model serves it", async () => {
    const rt = runtime();
    const userId = randomUUID();
    const [s1, s2] = [randomUUID(), randomUUID()].sort();
    owners.set(userId, { eligible: true, snapshotSequence: 1, sessions: [s1] });
    await publish(backbone.sql, changedEvent(userId, 2, s2));
    await rt.consume();
    expect(await rt.orchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });
    const served = await readLearnerHome(l4.sql, userId);
    expect(served).toMatchObject({ status: "ok", response: { preparationId: PREP } });

    // the state of a learner attached by the W4-I..W4-N runtime: LIVE checkpoints, no scope row (the table is new in W4-O)
    await l4.sql`DELETE FROM learner_home_preparations WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid`;
    const stranded = await readLearnerHome(l4.sql, userId);
    expect(stranded).toMatchObject({ status: "ok", response: { preparationId: null } });
    if (stranded.status !== "ok") throw new Error("unreachable");
    expect(Object.values(stranded.response.tiles).every((t) => t.status === "warming")).toBe(true);
    // no source bootstrap will ever revisit it …
    for (const source of RUNTIME_SOURCE_NAMES) expect(await rt.listWarmingLearners(500, [], source), source).not.toContain(userId);
    // … but the scope-repair duty lists it
    const repair = rt.bootstrapTargets.find((t) => t.source === PREPARATION_SCOPE_REPAIR_DUTY);
    expect(repair).toBeDefined();
    expect(await repair!.listWarmingLearners(500, [])).toContain(userId);

    // an owner answer that is not a baseline leaves it unscoped (and listed, so the runner backs it off and retries)
    owners.set(userId, { eligible: false, snapshotSequence: 1, sessions: [s1] });
    expect(await rt.refreshPreparationScope(userId)).toEqual({ status: "skipped_ineligible" });
    expect(await repair!.listWarmingLearners(500, [])).toContain(userId);

    // the continuous runner repairs it unattended
    owners.set(userId, { eligible: true, snapshotSequence: 1, sessions: [s1] });
    const scopeOf = async () =>
      (await l4.sql`SELECT preparation_id::text AS p FROM learner_home_preparations WHERE projection_version = ${LEARNER_HOME_PROJECTION.version} AND user_id = ${userId}::uuid`).map((r) => String(r.p));
    const controller = new AbortController();
    let passes = 0;
    const summary = await runProjectionLoop({
      signal: controller.signal,
      consume: async () => {
        const r = await rt.consume();
        passes += 1;
        if ((await scopeOf()).length > 0 || passes > 30) controller.abort();
        return r;
      },
      bootstrapTargets: rt.bootstrapTargets,
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });
    expect(await scopeOf()).toEqual([PREP]);
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(1);
    expect(passes).toBeLessThanOrEqual(30);
    expect(await repair!.listWarmingLearners(500, [])).not.toContain(userId);

    // served exactly as before the scope was lost
    const repaired = await readLearnerHome(l4.sql, userId);
    if (served.status !== "ok" || repaired.status !== "ok") throw new Error("read model not ok");
    expect(repaired.response.preparationId).toBe(PREP);
    expect(repaired.response.tiles).toEqual(served.response.tiles);
    expect(repaired.response.sources).toEqual(served.response.sources);
  });
});
