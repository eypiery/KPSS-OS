/**
 * W7-B — the five Wave 7 learning facts leave LearnerHome untouched (WAVE7_EXECUTION_BRIEF §4 W7-B scope (2), T4).
 *
 * From W7-P on, every Progress write also emits one of five row-state facts on the learner's NEW stream
 * (`aggregateType = "learner_learning_facts"`): `topic.progress.changed`, `wrong.answer.changed`, `sr.review.recorded`,
 * `study.session.state.changed`, `sr.item.state.changed` v1. Once P registers them in `SOURCE_CONTRACTS`, the Node relay
 * carries them to the read-api backbone too. This test publishes envelopes of all five types for a LIVE learner on the
 * real composed read-api runtime (real backbone reader, real L4, stand-in owners over HTTP) and proves the dashboard
 * inputs are byte-identical before and after: `questionsByDate` (the learner's projected study sessions), the review
 * queue (`reviewQueueCount`, `atRiskTopics`) and the whole `tiles` / `sources` of the LearnerHome response. The consumer
 * is bound only to its five subscriptions, so it fetches none of the new types and writes no receipt for them.
 *
 * The envelopes follow the shapes the brief fixes for W7-C (§4 W7-C); they are replaced by W7-C's committed goldens once
 * those exist (BLOCKED-ON-SIBLING in the slice report).
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEnrichedEventEnvelope, type ReviewItemLiveState } from "@kpss/contracts";
import { composeReadApiRuntime, READ_API_CONSUMER_NAME, type ReadApiRuntime } from "../runtime/composition.js";
import { LEARNER_HOME_PROJECTION } from "../projection/study-session-source.js";
import { readLearnerHome } from "../projection/learner-home-read-model.js";
import { REVIEW_ITEM_SNAPSHOT_PATH } from "../sources/review-item-snapshot-client.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../sources/preparation-baseline-client.js";
import { PROGRESS_SNAPSHOT_PATH } from "../sources/progress-snapshot-client.js";
import { json, startTestOwner, type TestOwner } from "./source-test-server.js";
import { createTestBackboneDatabase, createTestL4Database, type TestDb } from "./test-db.js";
import { hasReceipt, publish } from "./test-support.js";

const PREP = "00000000-0000-4000-8000-0000000f0007";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const NOW = new Date("2026-09-08T09:00:00.000Z");
const USER = randomUUID();
const S1 = "00000000-0000-4000-8000-0000000c0001";
const S2 = "00000000-0000-4000-8000-0000000c0002";
const R1 = "00000000-0000-4000-8000-0000000a0001";
const R2 = "00000000-0000-4000-8000-0000000a0002";

const sessions = [
  { studySessionId: S1, date: "2026-09-07", subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 10, correct: 7, wrong: 2, blank: 1, durationMin: 25 },
  { studySessionId: S2, date: "2026-09-08", subjectId: "turkce", topicId: "paragraf", questionCount: 20, correct: 15, wrong: 4, blank: 1, durationMin: 30 },
];
const reviewItems: ReviewItemLiveState[] = [
  { userId: USER, reviewItemId: R1, deleted: false, refType: "konu", topicId: "temel-kavramlar", wrongAnswerId: null, currentStep: 1, nextReviewDate: "2026-09-05", status: "aktif", lapseCount: 2 },
  { userId: USER, reviewItemId: R2, deleted: false, refType: "yanlis", topicId: "paragraf", wrongAnswerId: null, currentStep: 3, nextReviewDate: "2026-09-08", status: "aktif", lapseCount: 0 },
];

const digest = (n: number) => ({ sha256: n.toString(16).padStart(64, "0"), length: n });

/** One envelope per Wave 7 learning-fact type, on the learner's `learner_learning_facts` stream (§4 W7-C shapes). */
function learningFacts(userId: string): Array<Record<string, unknown>> {
  const ts = "2026-09-08T08:59:00.000000Z";
  const payloads: Array<[string, Record<string, unknown>]> = [
    ["study.session.state.changed", { userId, studySessionId: S2, deleted: false, state: { date: "2026-09-08", subjectId: "turkce", topicId: "paragraf", taskId: null, questionCount: 99, correct: 99, wrong: 0, blank: 0, durationMin: null, source: null, createdAt: ts } }],
    ["sr.item.state.changed", { userId, reviewItemId: R2, deleted: true, state: null }],
    ["sr.review.recorded", { userId, srReviewId: randomUUID(), reviewItemId: R1, change: "recorded", review: { result: "hatirladim", stepBefore: 1, stepAfter: 3, reviewedAt: ts } }],
    ["wrong.answer.changed", { userId, wrongAnswerId: randomUUID(), deleted: false, state: { subjectId: "turkce", topicId: "paragraf", source: null, difficulty: "orta", mistakeReason: "x", correctReasoning: digest(1), tags: { sha256: digest(2).sha256, count: 0 }, status: "acik", consecutiveCorrect: 0, examId: null, hasPhoto: false, createdAt: ts, updatedAt: ts } }],
    ["topic.progress.changed", { userId, topicKey: "paragraf", deleted: false, cause: "topic_completed", state: { isCompleted: true, masteryScore: 80, masteryComponents: null, masteryCalculatedAt: null, createdAt: ts, updatedAt: ts } }],
  ];
  return payloads.map(([type, payload], i) =>
    createEnrichedEventEnvelope({
      eventId: randomUUID(),
      type: type as never,
      version: "1.0.0",
      occurredAt: "2026-09-08T08:59:00.000Z",
      traceId: "w7b-learning-facts",
      producer: "kpss-progress-api",
      payload,
      aggregateType: "learner_learning_facts",
      aggregateId: userId,
      aggregateVersion: i + 1,
      correlationId: "w7b-corr",
      causationId: null,
    } as never) as unknown as Record<string, unknown>,
  );
}

let l4: TestDb;
let backbone: TestDb;
let platform: TestOwner;
let progress: TestOwner;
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
    if (url.pathname === PROGRESS_SNAPSHOT_PATH) return json(res, 200, { userId, streamSequence: 2, items: sessions, nextCursor: null });
    if (url.pathname === REVIEW_ITEM_SNAPSHOT_PATH) return json(res, 200, { userId, streamSequence: 2, reviewItems, nextCursor: null });
    return json(res, 500, {});
  });
  // planner / exams / analytics are never bootstrapped here; any call to them is a test failure (500)
  unused = await startTestOwner((_req, res) => json(res, 500, {}));
  rt = composeReadApiRuntime({
    l4: l4.sql,
    backbone: backbone.sql,
    platform: { baseUrl: platform.baseUrl, credential: "w7b-test-platform-credential-0001", ...SOURCE_CONFIG },
    progress: { baseUrl: progress.baseUrl, credential: "w7b-test-progress-credential-0001", ...SOURCE_CONFIG },
    planner: { baseUrl: unused.baseUrl, credential: "w7b-test-planner-credential-0001", ...SOURCE_CONFIG },
    exams: { baseUrl: unused.baseUrl, credential: "w7b-test-exams-credential-0001", ...SOURCE_CONFIG },
    analytics: { baseUrl: unused.baseUrl, credential: "w7b-test-analytics-credential-0001", ...SOURCE_CONFIG },
    batchSize: 50,
  });
});

afterAll(async () => {
  await Promise.allSettled([platform?.close(), progress?.close(), unused?.close(), l4?.close(), backbone?.close()]);
});

/** The dashboard inputs and outputs that must not move. */
async function dashboardState(): Promise<string> {
  const v = LEARNER_HOME_PROJECTION.version;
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
  const tiles = home.response.tiles as unknown as Record<string, unknown>;
  return JSON.stringify({
    questionsByDate: questionsByDate.map((r) => [String(r.d), Number(r.q)]),
    reviewItems: queue.map((r) => [String(r.id), String(r.d), Number(r.current_step), String(r.status), Number(r.lapse_count)]),
    reviewQueueCount: tiles.reviewQueueCount,
    atRiskTopics: tiles.atRiskTopics,
    tiles,
    sources: home.response.sources,
    preparationId: home.response.preparationId,
  });
}

describe("W7-B — the five learning facts on the read-api backbone leave LearnerHome byte-identical", () => {
  it("a LIVE learner's questionsByDate, reviewQueueCount and atRiskTopics (and every tile) do not move", async () => {
    expect(await rt.orchestrator.bootstrapLearner({ userId: USER })).toMatchObject({ status: "attached", streamState: "LIVE" });
    expect(await rt.reviewItemsOrchestrator.bootstrapLearner({ userId: USER })).toMatchObject({ status: "attached", streamState: "LIVE" });
    const before = await dashboardState();
    const parsed = JSON.parse(before) as { questionsByDate: unknown[]; reviewItems: unknown[] };
    // non-vacuous: the dashboard has real inputs to disturb
    expect(parsed.questionsByDate).toEqual([["2026-09-07", 10], ["2026-09-08", 20]]);
    expect(parsed.reviewItems).toHaveLength(2);
    expect(JSON.parse(before).reviewQueueCount).toEqual({ status: "ready", value: 2 });

    const facts = learningFacts(USER);
    expect(new Set(facts.map((f) => f.type)).size).toBe(5);
    const ids: string[] = [];
    for (const [i, envelope] of facts.entries()) ids.push(await publish(backbone.sql, envelope, `2026-09-08T09:00:0${i}Z`));

    const pass = await rt.consume();
    expect(pass.fetched).toBe(0);
    for (const id of ids) expect(await hasReceipt(backbone.sql, READ_API_CONSUMER_NAME, id)).toBe(false);
    expect(await dashboardState()).toBe(before);
    // the planner / exams / analytics stand-in was never asked for anything
    expect(unused.requests).toHaveLength(0);
  });
});
