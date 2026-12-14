/**
 * W8-B — the two Wave 8 Planner facts leave LearnerHome untouched (WAVE8_EXECUTION_BRIEF §4 W8-B, T4, T5).
 *
 * From W8-P on, every Planner write also emits one row-state fact per written row on the learner's NEW stream
 * (`aggregateType = "learner_planner_facts"`): `planner.program-day.state.changed` v1 and `planner.task.state.changed`
 * v1. Once P registers them in `SOURCE_CONTRACTS`, the Node relay carries them to the read-api backbone too (T5). This
 * test publishes envelopes of BOTH types — W8-C's committed golden vectors, re-addressed to a LIVE learner with their
 * `rowSha256` recomputed, each validated by the contract — on the real composed read-api runtime (real backbone reader,
 * real L4, stand-in owners over HTTP), for a learner whose planner days ARE projected (planner stream LIVE, its program
 * days and tasks in L4), and proves the dashboard is byte-identical before and after: the projected planner days and
 * tasks, `questionsByDate`, the review queue and the whole `tiles` / `sources` of the LearnerHome response. The consumer
 * is bound only to its subscriptions, so it fetches none of the new types and writes no receipt for them.
 */

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  computePlannerProgramDayRowSha256,
  computePlannerTaskRowSha256,
  plannerProgramDayRowStateOf,
  plannerTaskRowStateOf,
  validatePlannerProgramDayStateChangedEvent,
  validatePlannerTaskStateChangedEvent,
  type PlannerDayState,
  type ReviewItemLiveState,
} from "@kpss/contracts";
import { composeReadApiRuntime, READ_API_CONSUMER_NAME, type ReadApiRuntime } from "../runtime/composition.js";
import { LEARNER_HOME_PROJECTION } from "../projection/study-session-source.js";
import { readLearnerHome } from "../projection/learner-home-read-model.js";
import { REVIEW_ITEM_SNAPSHOT_PATH } from "../sources/review-item-snapshot-client.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../sources/preparation-baseline-client.js";
import { PROGRESS_SNAPSHOT_PATH } from "../sources/progress-snapshot-client.js";
import { PLANNER_SNAPSHOT_PATH } from "../sources/planner-snapshot-client.js";
import { json, startTestOwner, type TestOwner } from "./source-test-server.js";
import { createTestBackboneDatabase, createTestL4Database, type TestDb } from "./test-db.js";
import { hasReceipt, publish } from "./test-support.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const PREP = "00000000-0000-4000-8000-0000000f0008";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const NOW = new Date("2026-09-08T09:00:00.000Z");
const USER = randomUUID();
const S1 = "00000000-0000-4000-8000-0000000c8001";
const R1 = "00000000-0000-4000-8000-0000000a8001";
const D1 = "00000000-0000-4000-8000-0000000d8001";
const D2 = "00000000-0000-4000-8000-0000000d8002";
const T1 = "00000000-0000-4000-8000-0000000e8001";
const T2 = "00000000-0000-4000-8000-0000000e8002";
const T3 = "00000000-0000-4000-8000-0000000e8003";

const sessions = [{ studySessionId: S1, date: "2026-09-07", subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 12, correct: 8, wrong: 3, blank: 1, durationMin: 25 }];
const reviewItems: ReviewItemLiveState[] = [
  { userId: USER, reviewItemId: R1, deleted: false, refType: "konu", topicId: "temel-kavramlar", wrongAnswerId: null, currentStep: 1, nextReviewDate: "2026-09-05", status: "aktif", lapseCount: 1 },
];

function task(taskId: string, sortOrder: number, status: "bekliyor" | "tamamlandi" = "bekliyor") {
  return { taskId, type: "konu_calisma" as const, status, title: `Görev ${sortOrder + 1}`, subjectKey: "matematik", topicKey: "temel-kavramlar", targetQuestions: 20, carried: false, sortOrder };
}
const plannerDays: PlannerDayState[] = [
  { userId: USER, programDayId: D1, date: "2026-09-07", dayNumber: 55, phase: "deneme", isBuffer: false, isRestDay: false, isExamDay: false, closed: true, tasks: [task(T1, 0, "tamamlandi"), task(T2, 1)] },
  { userId: USER, programDayId: D2, date: "2026-09-08", dayNumber: 56, phase: "deneme", isBuffer: false, isRestDay: false, isExamDay: false, closed: false, tasks: [task(T3, 0)] },
];

interface FactGolden {
  vectors: Array<{ name: string; envelope: Record<string, unknown> }>;
}

/**
 * Every golden vector of both Planner fact types, re-addressed to `userId` on its `learner_planner_facts` stream
 * (fresh event ids, versions 1..n) and naming the learner's PROJECTED day / task ids, with `rowSha256` recomputed — each
 * still a strictly valid fact.
 */
async function plannerFacts(userId: string): Promise<Array<Record<string, unknown>>> {
  const load = async (stem: string) => JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance", `${stem}.golden.json`), "utf8")) as FactGolden;
  const dayGolden = await load("planner.program-day-state-changed.v1");
  const taskGolden = await load("planner.task-state-changed.v1");
  const out: Array<Record<string, unknown>> = [];
  let version = 0;
  for (const v of dayGolden.vectors) {
    const payload: Record<string, unknown> = { ...(v.envelope.payload as Record<string, unknown>), userId, programDayId: version % 2 === 0 ? D1 : D2 };
    payload.rowSha256 = computePlannerProgramDayRowSha256(plannerProgramDayRowStateOf(payload as never));
    const envelope = { ...v.envelope, eventId: randomUUID(), aggregateId: userId, aggregateVersion: ++version, payload };
    expect(validatePlannerProgramDayStateChangedEvent(envelope), v.name).toBe(true);
    out.push(envelope);
  }
  for (const v of taskGolden.vectors) {
    const payload: Record<string, unknown> = { ...(v.envelope.payload as Record<string, unknown>), userId, taskId: [T1, T2, T3][version % 3], programDayId: D1 };
    payload.rowSha256 = computePlannerTaskRowSha256(plannerTaskRowStateOf(payload as never));
    const envelope = { ...v.envelope, eventId: randomUUID(), aggregateId: userId, aggregateVersion: ++version, payload };
    expect(validatePlannerTaskStateChangedEvent(envelope), v.name).toBe(true);
    out.push(envelope);
  }
  return out;
}

let l4: TestDb;
let backbone: TestDb;
let platform: TestOwner;
let progress: TestOwner;
let planner: TestOwner;
let unused: TestOwner;
let rt: ReadApiRuntime;

beforeAll(async () => {
  l4 = await createTestL4Database();
  backbone = await createTestBackboneDatabase();
  platform = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId, eligible: true });
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });
  progress = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (userId !== USER) return json(res, 500, {});
    if (url.pathname === PROGRESS_SNAPSHOT_PATH) return json(res, 200, { userId, streamSequence: 1, items: sessions, nextCursor: null });
    if (url.pathname === REVIEW_ITEM_SNAPSHOT_PATH) return json(res, 200, { userId, streamSequence: 1, reviewItems, nextCursor: null });
    return json(res, 500, {});
  });
  planner = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (userId !== USER || url.pathname !== PLANNER_SNAPSHOT_PATH) return json(res, 500, {});
    return json(res, 200, { userId, streamSequence: 2, days: plannerDays, nextCursor: null });
  });
  // exams / analytics are never bootstrapped here; any call to them is a test failure (500)
  unused = await startTestOwner((_req, res) => json(res, 500, {}));
  rt = composeReadApiRuntime({
    l4: l4.sql,
    backbone: backbone.sql,
    platform: { baseUrl: platform.baseUrl, credential: "w8b-test-platform-credential-0001", ...SOURCE_CONFIG },
    progress: { baseUrl: progress.baseUrl, credential: "w8b-test-progress-credential-0001", ...SOURCE_CONFIG },
    planner: { baseUrl: planner.baseUrl, credential: "w8b-test-planner-credential-0001", ...SOURCE_CONFIG },
    exams: { baseUrl: unused.baseUrl, credential: "w8b-test-exams-credential-0001", ...SOURCE_CONFIG },
    analytics: { baseUrl: unused.baseUrl, credential: "w8b-test-analytics-credential-0001", ...SOURCE_CONFIG },
    batchSize: 50,
  });
});

afterAll(async () => {
  await Promise.allSettled([platform?.close(), progress?.close(), planner?.close(), unused?.close(), l4?.close(), backbone?.close()]);
});

/** The dashboard inputs and outputs that must not move. */
async function dashboardState(): Promise<string> {
  const v = LEARNER_HOME_PROJECTION.version;
  const days = await l4.sql`
    SELECT program_day_id::text AS id, to_char(day_date, 'YYYY-MM-DD') AS d, day_number, phase, is_buffer, is_rest_day
    FROM learner_home_planner_days WHERE projection_version = ${v} AND user_id = ${USER}::uuid ORDER BY program_day_id
  `;
  const tasks = await l4.sql`
    SELECT task_id::text AS id, program_day_id::text AS day, task_type, status, title, target_questions, carried, sort_order
    FROM learner_home_planner_tasks WHERE projection_version = ${v} AND user_id = ${USER}::uuid ORDER BY task_id
  `;
  const questionsByDate = await l4.sql`
    SELECT to_char(completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS d, sum(correct_count + wrong_count + blank_count)::int AS q
    FROM learner_home_study_sessions
    WHERE projection_version = ${v} AND user_id = ${USER}::uuid GROUP BY 1 ORDER BY 1
  `;
  const queue = await l4.sql`
    SELECT review_item_id::text AS id, to_char(next_review_date, 'YYYY-MM-DD') AS d, current_step, status, lapse_count FROM learner_home_review_items
    WHERE projection_version = ${v} AND user_id = ${USER}::uuid ORDER BY review_item_id
  `;
  const home = await readLearnerHome(l4.sql, USER, { now: NOW });
  if (home.status !== "ok") throw new Error(`learner home not ok: ${home.status}`);
  return JSON.stringify({
    plannerDays: days.map((r) => [String(r.id), String(r.d), Number(r.day_number), String(r.phase), Boolean(r.is_buffer), Boolean(r.is_rest_day)]),
    plannerTasks: tasks.map((r) => [String(r.id), String(r.day), String(r.task_type), String(r.status), String(r.title), r.target_questions, Boolean(r.carried), Number(r.sort_order)]),
    questionsByDate: questionsByDate.map((r) => [String(r.d), Number(r.q)]),
    reviewItems: queue.map((r) => [String(r.id), String(r.d), Number(r.current_step), String(r.status), Number(r.lapse_count)]),
    tiles: home.response.tiles,
    sources: home.response.sources,
    preparationId: home.response.preparationId,
  });
}

describe("W8-B — the two Planner facts on the read-api backbone leave LearnerHome byte-identical", () => {
  it("a LIVE learner's projected planner days / tasks, questionsByDate, review queue and every tile do not move", async () => {
    expect(await rt.orchestrator.bootstrapLearner({ userId: USER })).toMatchObject({ status: "attached", streamState: "LIVE" });
    expect(await rt.reviewItemsOrchestrator.bootstrapLearner({ userId: USER })).toMatchObject({ status: "attached", streamState: "LIVE" });
    expect(await rt.plannerOrchestrator.bootstrapLearner({ userId: USER })).toMatchObject({ status: "attached", streamState: "LIVE" });
    const before = await dashboardState();
    const parsed = JSON.parse(before) as { plannerDays: unknown[]; plannerTasks: unknown[]; questionsByDate: unknown[]; reviewItems: unknown[] };
    // non-vacuous: the planner days and the other dashboard inputs are really projected
    expect(parsed.plannerDays).toHaveLength(2);
    expect(parsed.plannerTasks).toHaveLength(3);
    expect(parsed.questionsByDate).toEqual([["2026-09-07", 12]]);
    expect(parsed.reviewItems).toHaveLength(1);

    const facts = await plannerFacts(USER);
    expect(new Set(facts.map((f) => f.type))).toEqual(new Set(["planner.program-day.state.changed", "planner.task.state.changed"]));
    expect(new Set(facts.map((f) => f.aggregateType))).toEqual(new Set(["learner_planner_facts"]));
    const ids: string[] = [];
    for (const [i, envelope] of facts.entries()) ids.push(await publish(backbone.sql, envelope, `2026-09-08T09:00:${String(i % 60).padStart(2, "0")}Z`));

    const pass = await rt.consume();
    expect(pass.fetched).toBe(0);
    for (const id of ids) expect(await hasReceipt(backbone.sql, READ_API_CONSUMER_NAME, id)).toBe(false);
    expect(await dashboardState()).toBe(before);
    // the planner owner was asked only for the one bootstrap snapshot; exams / analytics never
    expect(planner.requests).toHaveLength(1);
    expect(unused.requests).toHaveLength(0);
  });
});
