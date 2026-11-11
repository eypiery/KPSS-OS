/**
 * W4-O — EQUIVALENCE PROOF of the LearnerHome read model (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O"): for ONE
 * deterministic fixture learner on a FIXED clock, the read path
 *
 *   real owner writes (Planner provisioning + task status / carry-over / rest day / appended task, Progress study
 *     sessions + review items, Exams create / delete, Analytics reconcile + archive)
 *   → each owner's `domain_outbox` (same transaction) → each owner's EXISTING relay → ONE shared `event_backbone`
 *   → the composed read-api runtime (consume → WARMING gap buffer → historical bootstrap through every owner's REAL
 *     snapshot route → live events) → L4
 *   → the REAL read-api HTTP server (`GET /v1/internal/learner-home`, Stage-1 caller `core`)
 *   → the REAL BFF client (`readApiServiceClient`, the singleton the dashboard will use)
 *
 * yields, tile by tile, the SAME values the existing dashboard fan-out (`src/app/(app)/dashboard-data.ts`:
 * `getDashboardCore`, `getProgramStartInfo`, `getExamTrend`, `getActiveInsight`, `getReviewQueueCount`) computes against
 * the same owners' REAL HTTP apps through the real edge-client singletons.
 *
 * INTENTIONAL, DOCUMENTED differences (spec "W4-O"; asserted explicitly below, never silently tolerated):
 *  1. `reviewQueueCount` — the fan-out adds Progress's `dueTodayCount` (every due item, overdue included) and
 *     `overdueCount` (the overdue subset again), so an overdue item is counted twice. The read model counts each due item
 *     ONCE (the fix). Asserted: fan-out = read model + overdue count, and read model = the number of due items.
 *  2. `atRiskTopics` — the read model carries `{ id, topicId }`; the display label stays a BFF concern (read-api has no
 *     curriculum dependency). Asserted: same ids in the same order, and the fan-out label equals the label the BFF renders
 *     from the read model's `topicId` with the same catalog rule.
 *  3. `examTrend` — the read model rounds each exam's total net to 2 decimals (`examTotalNet`); the fan-out sums floats.
 *     Asserted: equal at 2 decimals (the fixture's nets are exact, so they are also bit-equal here).
 *  4. `streak` — the read model's value is a number; the fan-out's is `number | null` only for its error path.
 *
 * The fan-out side runs with `LEARNER_HOME_TILES=` (the W4-S explicit rollback value: no tile routed). A final step then
 * unsets the flag (the W4-S cutover default) and proves the SAME dashboard getters serve every tile from this real read
 * route through the real BFF client, and that `LEARNER_HOME_TILES=` switches back to the fan-out.
 *
 * W4-S cutover e2e (steps 9–10, still the default = every tile routed): a real Exams command through the real edge client
 * returns its `causal` position, which the REAL `recordCausalWrite` stores in the session cookie (an in-memory
 * `next/headers` jar). With that event deliberately NOT relayed, ONLY `examTrend` falls back (to the owner's new value) and
 * every other tile stays on the read model; the background comparison (LEARNER_HOME_COMPARE=on) classifies the behind tile
 * as `warming`, never a mismatch. After relay + consume the tile is back on the read model, and the comparison of the
 * caught-up fixture reports ZERO non-allowlisted mismatches (the only non-`match` is the allowlisted review double count).
 *
 * Clock: `Date` is faked at 2026-07-25T09:00:00Z (12:00 in Europe/Istanbul — the same calendar date in UTC and TRT, so
 * Progress's UTC `today` default and the TRT dashboard/read-model `today` agree), advancing with real time; the Planner
 * clock is the same date. Placement: a root test (`src/test/`), because a service test must not import another service
 * (scope fences). Synthetic learner and credentials only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CANONICAL_TOPICS, getSubjectByKey } from "@kpss/curriculum";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  LEARNER_HOME_SOURCE_NAMES,
  LEARNER_HOME_TILE_NAMES,
  causalWriteOf,
  type CreateExamRequest,
  type CreateInsightInput,
  type LearnerHomeResponse,
  type LearnerHomeTile,
} from "@kpss/contracts";
// --- Progress (study sessions + review items) ---
import { createTestProgressDatabase, type TestPostgresInstance as ProgressPg } from "../../services/progress-api/src/__tests__/test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "../../services/progress-api/src/__tests__/test-backbone-helper.js";
import { createPostgresProgressRepositories } from "../../services/progress-api/src/adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../../services/progress-api/src/domain/types.js";
import { createProgressApp, type ProgressAppInstance } from "../../services/progress-api/src/app.js";
import { relayDrainOnce as progressRelayDrainOnce } from "../../services/progress-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as ProgressBackbone } from "../../services/progress-api/src/events/postgres-event-backbone.js";
import { readReviewItemStreamSequence } from "../../services/progress-api/src/events/review-item-stream.js";
import { readStudySessionStreamSequence } from "../../services/progress-api/src/events/study-session-stream.js";
// --- Planner ---
import { createTestPlannerDatabase, type TestPostgresInstance as PlannerPg } from "../../services/planner-api/src/__tests__/test-pg-helper.js";
import { PostgresPlannerRepository } from "../../services/planner-api/src/adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../services/planner-api/src/adapters/providers.js";
import { createPlannerApp, type PlannerAppInstance } from "../../services/planner-api/src/app.js";
import { MockPlannerClock } from "../../services/planner-api/src/domain/clock.js";
import { relayDrainOnce as plannerRelayDrainOnce } from "../../services/planner-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as PlannerBackbone } from "../../services/planner-api/src/events/postgres-event-backbone.js";
import { readPlannerStreamSequence } from "../../services/planner-api/src/events/planner-stream.js";
// --- Exams ---
import { createTestExamsDatabase, type TestPostgresInstance as ExamsPg } from "../../services/exams-api/src/__tests__/test-pg-helper.js";
import { PostgresExamsRepository } from "../../services/exams-api/src/adapters/postgres-exams-repository.js";
import { createExamsApp, type ExamsAppInstance } from "../../services/exams-api/src/app.js";
import { relayDrainOnce as examsRelayDrainOnce } from "../../services/exams-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as ExamsBackbone } from "../../services/exams-api/src/events/postgres-event-backbone.js";
import { readExamsStreamSequence } from "../../services/exams-api/src/events/exams-stream.js";
// --- Analytics ---
import { createTestAnalyticsDatabase, type TestAnalyticsPostgresInstance as AnalyticsPg } from "../../services/analytics-api/src/__tests__/test-pg-helper.js";
import { PostgresInsightsRepository } from "../../services/analytics-api/src/adapters/postgres-insights-repository.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../../services/analytics-api/src/app.js";
import { relayDrainOnce as analyticsRelayDrainOnce } from "../../services/analytics-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as AnalyticsBackbone } from "../../services/analytics-api/src/events/postgres-event-backbone.js";
import { readInsightStreamSequence } from "../../services/analytics-api/src/events/insight-stream.js";
// --- Read API ---
import { composeReadApiRuntime, type ReadApiRuntime } from "../../services/read-api/src/runtime/composition.js";
import { createReadApiServer } from "../../services/read-api/src/server/read-api-server.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../services/read-api/src/sources/preparation-baseline-client.js";
import { json, startTestOwner, type TestOwner } from "../../services/read-api/src/__tests__/source-test-server.js";
import { createTestL4Database, type TestDb } from "../../services/read-api/src/__tests__/test-db.js";
import type { HttpServer } from "@kpss/service-core";

// The dashboard's authenticated user is the fixture learner (the Supabase session is the only part not exercised).
const session = vi.hoisted(() => ({ userId: "", token: "" }));
vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: async () => (session.userId ? { id: session.userId, email: "w4o-fixture@kpss.test" } : null),
  getAuthenticatedUserToken: async () => (session.token ? session.token : null),
}));

// W4-R session cookie jar (steps 9–10): the REAL `@/lib/causal-highwater` signs / verifies its cookie through this jar.
// `headers()` behaves as outside a request scope (the request-lineage seam then mints its synthetic root, as before).
const cookieJar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      cookieJar.set(name, value);
    },
  }),
  headers: async () => {
    throw new Error("outside a request scope");
  },
}));

// The BFF code under comparison (imported after the mock is registered; vi.mock is hoisted).
import { getActiveInsight, getDashboardCore, getExamTrend, getProgramStartInfo, getReviewQueueCount } from "@/app/(app)/dashboard-data";
import { readApiServiceClient } from "@/lib/api-edge/read-api-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import { CAUSAL_HIGHWATER_SOURCE_COOKIES, readCausalHighwater, recordCausalWrite } from "@/lib/causal-highwater";
import { getLearnerHomeRoutingCounters, resetLearnerHomeRoutingCounters } from "@/lib/learner-home/routing";
import { getLearnerHomeCompareCounters, resetLearnerHomeCompareCounters, type LearnerHomeCompareCounters } from "@/lib/learner-home/compare";
import { trtToday } from "@/lib/trt-date";

const FIXED_NOW = new Date("2026-07-25T09:00:00.000Z");
const TODAY = "2026-07-25";
const PROGRAM_START = "2026-07-15";
const PREP = "00000000-0000-4000-8000-0000000f0e6e";
const USER_TOKEN = "synthetic-w4o-fixture-user-jwt";
const CORE_TO_READ_API = "synthetic-w4o-core-to-read-api-credential";
const READ_API_TO = {
  progress: "synthetic-w4o-read-api-to-progress-credential",
  planner: "synthetic-w4o-read-api-to-planner-credential",
  exams: "synthetic-w4o-read-api-to-exams-credential",
  analytics: "synthetic-w4o-read-api-to-analytics-credential",
} as const;
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const ENV_KEYS = [
  "PLANNER_API_BASE_URL",
  "PROGRESS_API_BASE_URL",
  "EXAMS_API_BASE_URL",
  "ANALYTICS_API_BASE_URL",
  "READ_API_BASE_URL",
  "READ_API_SERVICE_SECRET",
  "LEARNER_HOME_TILES",
  "LEARNER_HOME_COMPARE",
] as const;

const userId = randomUUID(); // random per run so a persistent live lane never mixes runs; the fixture CONTENT is fixed
const curriculum = new CanonicalPlannerCurriculumProvider();
const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

let progressDb: ProgressPg;
let plannerDb: PlannerPg;
let examsDb: ExamsPg;
let analyticsDb: AnalyticsPg;
let backboneDb: TestBackboneInstance;
let l4: TestDb;
let progressRepos: ProgressRepositories;
let plannerRepo: PostgresPlannerRepository;
let examsRepo: PostgresExamsRepository;
let insightsRepo: PostgresInsightsRepository;
let progressApp: ProgressAppInstance;
let plannerApp: PlannerAppInstance;
let examsApp: ExamsAppInstance;
let analyticsApp: AnalyticsAppInstance;
let platform: TestOwner;
let readServer: HttpServer;
let rt: ReadApiRuntime;

const baseOf = (port: number): string => `http://127.0.0.1:${port}`;

beforeAll(async () => {
  [progressDb, plannerDb, examsDb, analyticsDb, backboneDb, l4] = await Promise.all([
    createTestProgressDatabase(),
    createTestPlannerDatabase(),
    createTestExamsDatabase(),
    createTestAnalyticsDatabase(),
    createTestEventBackbone(), // ONE shared backbone for all four relays (the helpers pin the same migration)
    createTestL4Database(),
  ]);
  // A persistent live owner DB may hold unrelated pending rows from other runs: start from empty queues.
  await progressDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  await plannerDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  await examsDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  await analyticsDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;

  progressRepos = createPostgresProgressRepositories(progressDb.sql);
  plannerRepo = new PostgresPlannerRepository(plannerDb.sql);
  examsRepo = new PostgresExamsRepository(examsDb.sql);
  insightsRepo = new PostgresInsightsRepository(analyticsDb.sql);

  // ONE user-token verifier for the four owners: the dashboard forwards the learner's JWT as Bearer.
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(USER_TOKEN, { sub: userId, email: "w4o-fixture@kpss.test", role: "authenticated" });

  // The REAL owner HTTP services. Each Stage-1 registry knows the read-api caller (snapshot routes); the dashboard's
  // user-scoped routes authenticate the learner's Bearer token.
  progressApp = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w4o-e2e", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.progress }) },
    verifier,
    repositories: progressRepos,
  });
  plannerApp = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-w4o-e2e", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.planner }) },
    verifier,
    repository: plannerRepo,
    clock: new MockPlannerClock(TODAY),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });
  examsApp = createExamsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-exams-w4o-e2e", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.exams }) },
    verifier,
    repository: examsRepo,
  });
  analyticsApp = createAnalyticsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-analytics-w4o-e2e", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.analytics }) },
    verifier,
    insightsRepository: insightsRepo,
  });
  const [progressPort, plannerPort, examsPort, analyticsPort] = await Promise.all([
    progressApp.server.listen(0),
    plannerApp.server.listen(0),
    examsApp.server.listen(0),
    analyticsApp.server.listen(0),
  ]);
  const bases = {
    progress: baseOf(progressPort.port),
    planner: baseOf(plannerPort.port),
    exams: baseOf(examsPort.port),
    analytics: baseOf(analyticsPort.port),
  };

  // The only stand-in: the Account / Preparation owner (eligibility + migrated baseline), not part of any tile's data.
  platform = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const id = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId: id, eligible: true });
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId: id, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });

  rt = composeReadApiRuntime({
    l4: l4.sql,
    backbone: backboneDb.sql,
    platform: { baseUrl: platform.baseUrl, credential: "synthetic-w4o-e2e-platform-credential", ...SOURCE_CONFIG },
    progress: { baseUrl: bases.progress, credential: READ_API_TO.progress, ...SOURCE_CONFIG },
    planner: { baseUrl: bases.planner, credential: READ_API_TO.planner, ...SOURCE_CONFIG },
    exams: { baseUrl: bases.exams, credential: READ_API_TO.exams, ...SOURCE_CONFIG },
    analytics: { baseUrl: bases.analytics, credential: READ_API_TO.analytics, ...SOURCE_CONFIG },
    batchSize: 200,
  });

  // The REAL read-api server (its production clock default — the faked `Date` below).
  readServer = createReadApiServer({ sql: l4.sql, serviceAuthCallersJson: JSON.stringify({ core: CORE_TO_READ_API }) });
  const readPort = await readServer.listen(0);

  // The BFF edge-client singletons resolve their base URLs / secrets from the env on every call.
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.PLANNER_API_BASE_URL = bases.planner;
  process.env.PROGRESS_API_BASE_URL = bases.progress;
  process.env.EXAMS_API_BASE_URL = bases.exams;
  process.env.ANALYTICS_API_BASE_URL = bases.analytics;
  process.env.READ_API_BASE_URL = baseOf(readPort.port);
  process.env.READ_API_SERVICE_SECRET = CORE_TO_READ_API;
  // W4-S: an unset LEARNER_HOME_TILES now serves every tile from the read model. This proof compares the FAN-OUT against
  // the read model, so it pins the explicit rollback value (no tile routed): the getters below are the pure fan-out.
  process.env.LEARNER_HOME_TILES = "";
  process.env.LEARNER_HOME_COMPARE = "off"; // steps 9–10 switch it on explicitly
  cookieJar.clear();
  session.userId = userId;
  session.token = USER_TOKEN;

  vi.useFakeTimers({ toFake: ["Date"], now: FIXED_NOW, shouldAdvanceTime: true });
}, 180_000);

afterAll(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cookieJar.clear();
  session.userId = "";
  session.token = "";
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  await Promise.allSettled([progressApp?.close(), plannerApp?.close(), examsApp?.close(), analyticsApp?.close(), platform?.close(), readServer?.close()]);
  await Promise.allSettled([progressDb?.close(), plannerDb?.close(), examsDb?.close(), analyticsDb?.close(), backboneDb?.close(), l4?.close()]);
});

// ---------------------------------------------------------------------------------------------------------------------
// Pipeline helpers
// ---------------------------------------------------------------------------------------------------------------------

type RelayResult = { claimed: number; published: number; failed: number; rejectedBySourceAuthority: number };

/** Drain one owner outbox to the shared backbone until nothing is pending. */
async function drain(name: string, once: () => Promise<RelayResult>): Promise<number> {
  let published = 0;
  for (let i = 0; i < 50; i++) {
    const r = await once();
    expect(r.failed, `${name} relay failures`).toBe(0);
    expect(r.rejectedBySourceAuthority, `${name} relay source-authority rejections`).toBe(0);
    published += r.published;
    if (r.claimed === 0) return published;
  }
  throw new Error(`${name} relay did not drain`);
}

/** Every owner's EXISTING relay, each with its own backbone adapter over the ONE shared backbone database. */
async function relayAll(): Promise<number> {
  const opts = { batchSize: 200 };
  return (
    (await drain("progress", () => progressRelayDrainOnce(progressDb.sql, new ProgressBackbone(backboneDb.sql), opts))) +
    (await drain("planner", () => plannerRelayDrainOnce(plannerDb.sql, new PlannerBackbone(backboneDb.sql), opts))) +
    (await drain("exams", () => examsRelayDrainOnce(examsDb.sql, new ExamsBackbone(backboneDb.sql), opts))) +
    (await drain("analytics", () => analyticsRelayDrainOnce(analyticsDb.sql, new AnalyticsBackbone(backboneDb.sql), opts)))
  );
}

/** Consume the backbone until the read-api consumer has nothing pending. Returns the summed outcomes. */
async function consumeAll(): Promise<Record<string, number>> {
  const outcomes: Record<string, number> = {};
  for (let i = 0; i < 100; i++) {
    const pass = await rt.consume();
    for (const [k, v] of Object.entries(pass.byOutcome)) outcomes[k] = (outcomes[k] ?? 0) + v;
    if (Number((await rt.projectionStats()).backbonePending) === 0) return outcomes;
  }
  throw new Error("consumer did not drain");
}

/** Each owner's authoritative stream sequence of the learner, per read-model source. */
async function ownerSequences(): Promise<Record<string, number>> {
  return {
    "progress.study_sessions": await progressDb.sql.begin((tx) => readStudySessionStreamSequence(tx, userId)),
    "planner.days": await readPlannerStreamSequence(plannerDb.sql, userId),
    "assessment.exams": await readExamsStreamSequence(examsDb.sql, userId),
    "progress.review_items": await readReviewItemStreamSequence(progressDb.sql, userId),
    "analytics.insights": await readInsightStreamSequence(analyticsDb.sql, userId),
  };
}

/** The read model over HTTP through the BFF client; null (the client's "unavailable") fails the test. */
async function readHome(): Promise<LearnerHomeResponse> {
  const home = await readApiServiceClient.getLearnerHome(userId);
  if (home === null) throw new Error("readApiServiceClient.getLearnerHome returned null (read model unavailable)");
  return home;
}

function ready<T>(tile: LearnerHomeTile<T>, name: string): T {
  if (tile.status !== "ready") throw new Error(`tile ${name} is ${tile.status}, expected ready`);
  return tile.value;
}

/** The label the BFF renders for an at-risk review item (the `dashboard-data.ts` catalog rule, applied to a topic id). */
function atRiskLabel(topicId: string | null): string {
  const topic = CANONICAL_TOPICS.find((t) => t.key === (topicId ?? "")) ?? CANONICAL_TOPICS.find((t) => t.name === (topicId ?? ""));
  if (!topic) return "Tekrar maddesi";
  return `${getSubjectByKey(topic.subjectKey)?.name ?? "Ders"} · ${topic.name}`;
}

function examRequest(date: string, name: string, results: CreateExamRequest["subjectResults"]): CreateExamRequest {
  return { date, name, publisher: "W4-O e2e yayınevi", type: "genel_deneme", durationMin: 135, totalQuestions: 120, note: null, subjectResults: results, topicResults: [] };
}

function signal(key: string, severity: CreateInsightInput["severity"]): CreateInsightInput {
  return {
    type: "zayif_konu",
    severity,
    title: `Zayıf konu: ${key}`,
    body: `${key} konusunda son denemelerde düşüş var.`,
    subjectId: "matematik",
    topicId: key,
    ruleKey: "R1",
    dedupeKey: `R1:${key}`,
  };
}

async function programDay(dayNumber: number): Promise<{ id: string; date: string; tasks: Array<{ id: string; status: string; type: string }> }> {
  const day = await plannerRepo.getProgramDay(userId, dayNumber);
  if (!day) throw new Error(`program day ${dayNumber} missing`);
  return day;
}

// ---------------------------------------------------------------------------------------------------------------------
// The proof
// ---------------------------------------------------------------------------------------------------------------------

describe("W4-O — LearnerHome read model ≡ dashboard fan-out for a deterministic fixture learner", () => {
  it("every tile served by read-api over HTTP equals the fan-out value of the same owners (documented differences asserted)", async () => {
    expect(trtToday()).toBe(TODAY);
    const progressProvider = new InMemoryPlannerProgressProvider();

    // ---- 1. ROUND 1 of real owner writes (all before the learner has any baseline) ----------------------------------
    // Planner: provisioning from the first program date (day 1 = 2026-07-15 … today = day 11; week window = days 4..10).
    expect(await plannerRepo.ensureProvisioned(userId, PROGRAM_START, curriculum)).toMatchObject({ status: "provisioned" });
    const d4 = await programDay(4);
    const d5 = await programDay(5);
    const d6 = await programDay(6);
    const d7 = await programDay(7);
    const d9 = await programDay(9);
    const d10 = await programDay(10);
    expect([d4.date, d5.date, d6.date, d7.date, d9.date, d10.date]).toEqual(["2026-07-18", "2026-07-19", "2026-07-20", "2026-07-21", "2026-07-23", "2026-07-24"]);
    await plannerRepo.setTaskStatus(userId, d4.tasks[0].id, { status: "tamamlandi" });
    await plannerRepo.carryOverPendingTasks(userId, d5.date, progressProvider); // day 5's pending tasks → day 6 (carried)
    await plannerRepo.setTaskStatus(userId, d6.tasks[0].id, { status: "tamamlandi" });
    await plannerRepo.setTaskStatus(userId, d7.tasks[0].id, { status: "iptal", cancelNote: "W4-O e2e — iptal" });
    await plannerRepo.declareRestDay(userId, d9.id); // neutral: transparent for the streak
    await plannerRepo.setTaskStatus(userId, d10.tasks[0].id, { status: "tamamlandi" });

    // Progress study sessions: before the window, inside it, today and in the future.
    const session = (date: string, questionCount: number) =>
      progressRepos.studySessions.createStudySession(userId, {
        subjectId: "matematik",
        topicId: "problemler",
        questionCount,
        correct: questionCount - 2,
        wrong: 2,
        blank: 0,
        durationMin: 30,
        date,
      });
    const sBefore = await session("2026-07-17", 10);
    const sDay5 = await session("2026-07-19", 20);
    await session("2026-07-21", 15); // day 7 (its only task change is a cancellation): active by questions alone
    await session("2026-07-24", 30);
    await session("2026-07-26", 12); // tomorrow: in no window

    // Progress review items: four due (three overdue + today), two not yet due.
    const sr = (topicId: string, nextReviewDate: string) => progressRepos.sr.createSrItem(userId, { refType: "konu", topicId, nextReviewDate });
    const srProblemler = await sr("problemler", "2026-07-20");
    await sr("paragraf", "2026-07-21");
    await sr("sozcukte-anlam", "2026-07-23");
    await sr("cumlede-anlam", "2026-07-24");
    await sr("dil-bilgisi", TODAY);
    await sr("kesirler", "2026-07-30");

    // Exams (nets exact in binary floating point: wrong counts are multiples of 4).
    await examsRepo.createExam(userId, examRequest("2026-07-10", "A", [{ subjectId: "turkce", correct: 20, wrong: 8, blank: 2 }]));
    await examsRepo.createExam(userId, examRequest("2026-07-18", "B", [{ subjectId: "turkce", correct: 24, wrong: 4, blank: 2 }, { subjectId: "matematik", correct: 15, wrong: 12, blank: 3 }]));
    const examC = await examsRepo.createExam(userId, examRequest("2026-07-22", "C", [{ subjectId: "turkce", correct: 26, wrong: 4, blank: 0 }]));

    // Analytics: one reconcile, three severities.
    expect(await insightsRepo.reconcileInsights(userId, { signals: [signal("x", "kritik"), signal("y", "uyari"), signal("z", "bilgi")], evaluatedTopicIds: ["x", "y", "z"] })).toEqual({ created: 3, resolved: 0 });

    // ---- 2. relay + consume: no baseline yet, so everything is buffered (WARMING) -----------------------------------
    expect(await relayAll()).toBeGreaterThan(90);
    const buffered = await consumeAll();
    expect(buffered.BUFFERED_WARMING ?? 0).toBeGreaterThan(90);
    expect(buffered.QUARANTINED ?? 0).toBe(0);

    // The read route before any bootstrap: Preparation unresolved → every tile warming, every source WARMING (§R5.1).
    const cold = await readHome();
    expect(cold).toMatchObject({ userId, preparationId: null, today: TODAY });
    expect(cold.sources.map((s) => [s.source, s.streamState])).toEqual(LEARNER_HOME_SOURCE_NAMES.map((n) => [n, "WARMING"]));
    for (const name of LEARNER_HOME_TILE_NAMES) expect(cold.tiles[name], name).toEqual({ status: "warming" });

    // ---- 3. historical bootstrap through every owner's REAL snapshot route ------------------------------------------
    expect(await rt.plannerOrchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });
    // Partially warm: planner-only tiles are served, a tile that also needs study sessions is still warming.
    const partial = await readHome();
    expect(partial.preparationId).toBe(PREP);
    expect(partial.tiles.todayTasks.status).toBe("ready");
    expect(partial.tiles.weekSummary).toEqual({ status: "warming" });
    expect(partial.tiles.reviewQueueCount).toEqual({ status: "warming" });

    expect(await rt.orchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });
    expect(await rt.examsOrchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });
    expect(await rt.reviewItemsOrchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });
    expect(await rt.insightsOrchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });

    // ---- 4. ROUND 2 of real owner writes, delivered LIVE ------------------------------------------------------------
    const today = await programDay(11);
    expect(today.date).toBe(TODAY);
    // The daily close carries day 10's pending tasks onto TODAY: each carried copy keeps its source's sort_order, so today
    // holds sort_order TIES between its own and its carried tasks — both paths must order them the same way (by id).
    expect(await plannerRepo.carryOverPendingTasks(userId, d10.date, progressProvider)).toBeGreaterThan(0);
    const todayCarried = await plannerRepo.getProgramDay(userId, 11);
    const ties = (todayCarried?.tasks ?? []).filter(
      (c) => c.carriedFromTaskId !== null && (todayCarried?.tasks ?? []).some((n) => n.carriedFromTaskId === null && n.sortOrder === c.sortOrder),
    );
    expect(ties.length, "carried tasks tying a native sort_order on today").toBeGreaterThan(0);
    await plannerRepo.appendTask(userId, TODAY, { type: "soru_cozumu", title: "W4-O e2e — ek soru çözümü", subjectKey: "matematik", topicKey: "problemler", targetQuestions: 40, date: TODAY });
    await plannerRepo.setTaskStatus(userId, today.tasks[0].id, { status: "tamamlandi" });
    await session(TODAY, 25);
    await progressRepos.studySessions.updateStudySession(userId, { id: sDay5.summary.id, subjectId: "matematik", topicId: "problemler", questionCount: 22, correct: 20, wrong: 2, blank: 0, durationMin: 30 });
    await progressRepos.studySessions.deleteStudySession(userId, sBefore.summary.id);
    await progressRepos.sr.recordReview(userId, srProblemler.id, "hatirladim", TODAY); // reviewed → no longer due
    await examsRepo.createExam(userId, examRequest("2026-07-24", "D", [{ subjectId: "turkce", correct: 28, wrong: 0, blank: 2 }, { subjectId: "matematik", correct: 20, wrong: 8, blank: 2 }]));
    expect(await examsRepo.deleteExam(userId, examC.id)).toBe(true);
    const [kritik] = await analyticsDb.sql`SELECT id::text AS id FROM insights WHERE user_id = ${userId}::uuid AND topic_id = 'x'`;
    expect(await insightsRepo.archiveInsight(userId, String(kritik.id))).toBe(true);

    expect(await relayAll()).toBeGreaterThan(0);
    const live = await consumeAll();
    expect(Object.keys(live).every((o) => o === "APPLIED" || o === "BUFFERED_GAP"), JSON.stringify(live)).toBe(true);
    expect(live.APPLIED ?? 0).toBeGreaterThan(0);

    // ---- 5. the read model over HTTP: every source LIVE at the owner's own sequence ---------------------------------
    const home = await readHome();
    expect(home).toMatchObject({ userId, preparationId: PREP, today: TODAY });
    const sequences = await ownerSequences();
    expect(home.sources).toEqual(LEARNER_HOME_SOURCE_NAMES.map((source) => ({ source, watermark: sequences[source], streamState: "LIVE" })));
    for (const name of LEARNER_HOME_TILE_NAMES) expect(home.tiles[name].status, name).toBe("ready");

    // ---- 6. the dashboard fan-out against the same owners' real HTTP apps -------------------------------------------
    const [core, programStart, examTrend, activeInsight, reviewQueueCount, due] = await Promise.all([
      getDashboardCore(),
      getProgramStartInfo(),
      getExamTrend(),
      getActiveInsight(),
      getReviewQueueCount(),
      progressServiceClient.getDueReviews(USER_TOKEN),
    ]);

    // Non-vacuity: the fixture exercises every tile's non-empty branch (a failed fan-out returns empty values).
    expect(core.todayTasks.length).toBeGreaterThan(1);
    expect(core.weekSummary).not.toBeNull();
    expect(core.weekSummary?.tasksCarried).toBeGreaterThan(0);
    expect(core.weekSummary?.tasksCompleted).toBeGreaterThan(0);
    expect(core.weekSummary?.questionsActual).toBe(22 + 15 + 30);
    expect(core.atRiskTopics).toHaveLength(3);
    expect(core.disciplineScore).not.toBeNull();
    // today, day 10, (day 9 rest + day 8 buffer: neutral), days 7, 6, 5, 4 — day 3 lost its only session in round 2
    expect(core.streak).toBe(6);
    expect(examTrend).not.toBeNull();
    expect(examTrend?.previousNet).not.toBeNull();
    expect(activeInsight?.severity).toBe("uyari");
    expect(due?.items).toHaveLength(4);

    // ---- 7. tile by tile ---------------------------------------------------------------------------------------------
    const t = home.tiles;
    expect(ready(t.todayTasks, "todayTasks")).toEqual(core.todayTasks);
    expect(ready(t.programStart, "programStart")).toEqual(programStart); // program already started → null on both paths
    expect(ready(t.weekSummary, "weekSummary")).toEqual(core.weekSummary);
    expect(ready(t.disciplineScore, "disciplineScore")).toBe(core.disciplineScore);
    expect(ready(t.streak, "streak")).toBe(core.streak);
    expect(ready(t.activeInsight, "activeInsight")).toEqual(activeInsight);

    // Documented difference 2: ids (and order) equal; the label is rendered by the BFF from the read model's topicId.
    const atRisk = ready(t.atRiskTopics, "atRiskTopics");
    expect(atRisk.map((a) => a.id)).toEqual(core.atRiskTopics.map((a) => a.id));
    expect(atRisk.map((a) => atRiskLabel(a.topicId))).toEqual(core.atRiskTopics.map((a) => a.label));

    // Documented difference 3: equal at 2 decimals (and, for this fixture's exact nets, bit-equal).
    const trend = ready(t.examTrend, "examTrend");
    const round2 = (n: number | null): number | null => (n === null ? null : Math.round(n * 100) / 100);
    expect(trend).toEqual({ latestNet: round2(examTrend?.latestNet ?? null), previousNet: round2(examTrend?.previousNet ?? null) });
    expect(trend).toEqual(examTrend);
    expect(trend).toEqual({ latestNet: 28 + 20 - 2, previousNet: 24 - 1 + 15 - 3 });

    // Documented difference 1 (the double-count fix): the read model counts each due item once; the fan-out adds the
    // overdue subset a second time.
    const readCount = ready(t.reviewQueueCount, "reviewQueueCount");
    const overdue = (due?.items ?? []).filter((i) => i.nextReviewDate < TODAY).length;
    expect(readCount).toBe(due?.items.length);
    expect(readCount).toBe(4);
    expect(overdue).toBe(3);
    expect(reviewQueueCount).toBe(readCount + overdue);
    expect(reviewQueueCount).toBe(7);

    // ---- 8. W4-S cutover, end to end: LEARNER_HOME_TILES unset → the SAME getters serve every tile from the real read
    // route through the real BFF client (the double-count fix makes the switch observable); `=` (empty) rolls back. ------
    delete process.env.LEARNER_HOME_TILES;
    const [cutCore, cutProgramStart, cutExamTrend, cutActiveInsight, cutReviewQueueCount] = await Promise.all([
      getDashboardCore(),
      getProgramStartInfo(),
      getExamTrend(),
      getActiveInsight(),
      getReviewQueueCount(),
    ]);
    expect(cutReviewQueueCount).toBe(readCount); // 4, not the fan-out's 7
    expect(cutCore.todayTasks).toEqual(ready(t.todayTasks, "todayTasks"));
    expect(cutCore.weekSummary).toEqual(ready(t.weekSummary, "weekSummary"));
    expect(cutCore.disciplineScore).toBe(ready(t.disciplineScore, "disciplineScore"));
    expect(cutCore.streak).toBe(6);
    expect(cutCore.atRiskTopics).toEqual(atRisk.map((a) => ({ id: a.id, label: atRiskLabel(a.topicId) })));
    expect(cutProgramStart).toEqual(ready(t.programStart, "programStart"));
    expect(cutExamTrend).toEqual(trend);
    expect(cutActiveInsight).toEqual(ready(t.activeInsight, "activeInsight"));

    process.env.LEARNER_HOME_TILES = "";
    expect(await getReviewQueueCount()).toBe(7); // rollback: the fan-out again

    // ---- 9. W4-S default + W4-R: a source deliberately BEHIND the session's own write -------------------------------
    // A real Exams command through the real edge client; its `causal` position goes into the session cookie exactly as
    // the server action records it. The event stays UNRELAYED, so the read model's `assessment.exams` watermark is behind.
    delete process.env.LEARNER_HOME_TILES;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const examE = await examsServiceClient.createExam(
      USER_TOKEN,
      examRequest(TODAY, "E", [{ subjectId: "turkce", correct: 27, wrong: 0, blank: 3 }, { subjectId: "matematik", correct: 28, wrong: 0, blank: 2 }]),
    );
    const causal = causalWriteOf(examE);
    expect(causal).toEqual({ stream: "assessment.exams", streamSequence: await readExamsStreamSequence(examsDb.sql, userId) });
    await recordCausalWrite(userId, causal);
    expect(cookieJar.has(CAUSAL_HIGHWATER_SOURCE_COOKIES["assessment.exams"])).toBe(true); // its own source cookie
    expect(await readCausalHighwater(userId)).toEqual([causal]);
    const ownerTrend = { latestNet: 27 + 28, previousNet: 28 + 20 - 2 }; // the owner's authoritative trend after E

    // The real read route reports the exams source NOT covered; its tile itself is still ready (the stale value).
    const behindHome = await readApiServiceClient.getLearnerHome(userId, causal ? [causal] : []);
    expect(behindHome?.causalCoverage).toEqual([{ source: "assessment.exams", highwater: causal?.streamSequence, covered: false }]);
    expect(behindHome?.tiles.examTrend).toEqual({ status: "ready", value: trend });

    resetLearnerHomeRoutingCounters();
    resetLearnerHomeCompareCounters();
    process.env.LEARNER_HOME_COMPARE = "on";
    const [behindCore, behindProgramStart, behindExamTrend, behindActiveInsight, behindReviewQueueCount] = await Promise.all([
      getDashboardCore(),
      getProgramStartInfo(),
      getExamTrend(),
      getActiveInsight(),
      getReviewQueueCount(),
    ]);
    // ONLY the affected tile falls back (to the owner's new value) …
    expect(behindExamTrend).toEqual(ownerTrend);
    expect(behindExamTrend).not.toEqual(trend);
    // … every other tile stays on the read model (the review count is the read model's 4, not the fan-out's 7).
    expect(behindReviewQueueCount).toBe(readCount);
    expect(behindCore).toEqual(cutCore);
    expect(behindProgramStart).toEqual(cutProgramStart);
    expect(behindActiveInsight).toEqual(cutActiveInsight);
    const behindRouting = getLearnerHomeRoutingCounters();
    expect(behindRouting.examTrend).toEqual({ readModel: 0, fallbackUnavailable: 0, fallbackWarming: 0, fallbackBehind: 1 });
    for (const name of LEARNER_HOME_TILE_NAMES.filter((n) => n !== "examTrend")) {
      expect(behindRouting[name], name).toEqual({ readModel: 1, fallbackUnavailable: 0, fallbackWarming: 0, fallbackBehind: 0 });
    }

    // The background comparison of that load: the behind tile is `warming`, never a mismatch.
    const settledCompare = async (): Promise<LearnerHomeCompareCounters> => {
      await vi.waitFor(() => expect(getLearnerHomeCompareCounters().runs.completed + getLearnerHomeCompareCounters().runs.failed).toBe(1), {
        timeout: 30_000,
        interval: 50,
      });
      return getLearnerHomeCompareCounters();
    };
    const behindCompare = await settledCompare();
    expect(behindCompare.runs).toEqual({ started: 1, completed: 1, skippedDayBoundary: 0, failed: 0 });
    expect(behindCompare.tiles.examTrend).toEqual({ samples: 1, matches: 0, allowed: 0, mismatches: 0, warming: 1, unavailable: 0, fanOutUnavailable: 0 });
    for (const name of LEARNER_HOME_TILE_NAMES) expect(behindCompare.tiles[name].mismatches, name).toBe(0);

    // ---- 10. caught up: relay + consume → the tile is back on the read model; compare = zero non-allowlisted mismatches
    process.env.LEARNER_HOME_COMPARE = "off";
    expect(await relayAll()).toBeGreaterThan(0);
    const caughtUp = await consumeAll();
    expect(Object.keys(caughtUp).every((o) => o === "APPLIED"), JSON.stringify(caughtUp)).toBe(true);
    const coveredHome = await readApiServiceClient.getLearnerHome(userId, causal ? [causal] : []);
    expect(coveredHome?.causalCoverage).toEqual([{ source: "assessment.exams", highwater: causal?.streamSequence, covered: true }]);
    expect(coveredHome?.tiles.examTrend).toEqual({ status: "ready", value: ownerTrend });

    resetLearnerHomeRoutingCounters();
    resetLearnerHomeCompareCounters();
    process.env.LEARNER_HOME_COMPARE = "on";
    const [fullCore, , fullExamTrend, , fullReviewQueueCount] = await Promise.all([
      getDashboardCore(),
      getProgramStartInfo(),
      getExamTrend(),
      getActiveInsight(),
      getReviewQueueCount(),
    ]);
    expect(fullExamTrend).toEqual(ownerTrend);
    expect(fullReviewQueueCount).toBe(readCount);
    expect(fullCore).toEqual(cutCore);
    const fullRouting = getLearnerHomeRoutingCounters();
    for (const name of LEARNER_HOME_TILE_NAMES) {
      expect(fullRouting[name], name).toEqual({ readModel: 1, fallbackUnavailable: 0, fallbackWarming: 0, fallbackBehind: 0 });
    }

    const fullCompare = await settledCompare();
    expect(fullCompare.runs).toEqual({ started: 1, completed: 1, skippedDayBoundary: 0, failed: 0 });
    for (const name of LEARNER_HOME_TILE_NAMES) {
      const c = fullCompare.tiles[name];
      expect(c.samples, name).toBe(1);
      expect([c.mismatches, c.warming, c.unavailable], name).toEqual([0, 0, 0]);
      // The ONLY allowlisted difference this fixture exercises: the review queue double count (4 vs 7).
      expect(c.allowed, name).toBe(name === "reviewQueueCount" ? 1 : 0);
    }
    process.env.LEARNER_HOME_COMPARE = "off";

    // No compare mismatch / unavailable / failure line was logged, and no logged line carries the learner id.
    const lines = warn.mock.calls.map((args) => args.map(String).join(" "));
    expect(lines.filter((l) => /learner_home\.compare\.(mismatch|unavailable|failed)/.test(l))).toEqual([]);
    expect(lines.filter((l) => l.toLowerCase().includes(userId.toLowerCase()))).toEqual([]);
    warn.mockRestore();
  }, 240_000);
});
