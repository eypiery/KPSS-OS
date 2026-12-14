/**
 * Wave 4 DEV_READY — the LOCAL END-TO-END closure proof (docs/architecture/WAVE4_REMAINING_PLAN.md "Wave 4 DEV_READY
 * closure"). ONE deterministic fixture learner on a FIXED clock, every Wave 4 moving part at once:
 *
 *   ALL four owners (Progress study sessions + review items, Planner, Exams, Analytics insights) as their REAL HTTP apps,
 *     with real writes → each owner's `domain_outbox` → each owner's EXISTING relay → ONE shared `event_backbone`
 *   → the read-api WORKER runtime (`composeReadApiRuntime` driven by the real `runProjectionLoop`: consume → WARMING buffer →
 *     the unattended bootstrap sweep over every owner's REAL snapshot route → live events) → L4
 *   → the REAL read-api HTTP server (`GET /v1/internal/learner-home`, Stage-1 caller `core`)
 *   → the REAL BFF dashboard functions (`src/app/(app)/dashboard-data.ts`) at the W4-S DEFAULT (LEARNER_HOME_TILES unset:
 *     every tile served by the read model), with the W4-P comparison ON (LEARNER_HOME_COMPARE=on)
 *
 * and then the W4-T `RebuildProjection` workflow (`runtime.rebuild`) building v2 from the owners while live events keep
 * arriving (dual-apply), validating it, switching the read pointer atomically and retiring v1.
 *
 * Proven, in order:
 *  1. the worker attaches all five sources LIVE at each owner's own stream sequence (no QUARANTINED / GAP left);
 *  2. the W4-S default serves EVERY tile from the read model (routing counters), and the dashboard equals the pure fan-out
 *     (LEARNER_HOME_TILES= rollback) tile by tile — the only difference the W4-O allowlisted review double count;
 *  3. the W4-P comparison of that load reports ZERO non-allowlisted mismatches (and no warming / unavailable);
 *  4. W4-T: start (v1 → v2) → per-source snapshots into v2, with real owner writes landing mid-rebuild in BOTH versions
 *     (an already-snapshotted source applies live in v2; a not-yet-snapshotted one buffers and its snapshot covers it) while
 *     the read route keeps serving v1 → validation passed → the pointer is switched (active 2, previous 1);
 *  5. after the switch the read route serves v2, v1 and v2 compose the same tiles, the dashboard (read model) still equals
 *     the fan-out and the comparison is still clean; the mid-rebuild writes are visible on the dashboard;
 *  6. retire v1 → a post-retire write applies to v2 ONLY and the dashboard still equals the fan-out with a clean comparison;
 *  7. no compare mismatch / unavailable / failure line was logged and no logged line carries the learner id.
 *
 * NOT exercised here (honest scope): (a) the PLATFORM owner — Account materialization eligibility and the Preparation
 * migrated baseline, served by the Spring platform in reality — is a STAND-IN HTTP owner in this test (`startTestOwner`,
 * fixed answers: eligible, one baseline Preparation); the real Spring endpoints are covered by the Spring suite and the
 * read-api client tests, not by this run. (b) The dashboard's Supabase session is mocked (`@/lib/supabase/server`).
 * "Real HTTP apps" above means the four DATA owners only.
 *
 * Placement: a root test (`src/test/`), because a service test must not import another service (scope fences). Clock: `Date`
 * is faked at 2026-07-25T09:00:00Z (12:00 Europe/Istanbul, the same calendar date in UTC and TRT), advancing with real time.
 * Synthetic learner and credentials only; nothing here logs a business value.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  LEARNER_HOME_SOURCE_NAMES,
  LEARNER_HOME_TILE_NAMES,
  type CreateExamRequest,
  type CreateInsightInput,
  type LearnerHomeResponse,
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
import { composeReadApiRuntime, RUNTIME_SOURCE_NAMES, type ReadApiRuntime } from "../../services/read-api/src/runtime/composition.js";
import { runProjectionLoop } from "../../services/read-api/src/runtime/projection-runner.js";
import { createReadApiServer } from "../../services/read-api/src/server/read-api-server.js";
import { readLearnerHome } from "../../services/read-api/src/projection/learner-home-read-model.js";
import { readProjectionPointer } from "../../services/read-api/src/projection/projection-pointer.js";
import { LEARNER_HOME_PROJECTION, STUDY_SESSIONS_SOURCE_NAME } from "../../services/read-api/src/projection/study-session-source.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../services/read-api/src/sources/preparation-baseline-client.js";
import { json, startTestOwner, type TestOwner } from "../../services/read-api/src/__tests__/source-test-server.js";
import { createTestL4Database, type TestDb } from "../../services/read-api/src/__tests__/test-db.js";
import type { HttpServer } from "@kpss/service-core";

// The dashboard's authenticated user is the fixture learner (the Supabase session is mocked; the platform owner is a stand-in, below).
const session = vi.hoisted(() => ({ userId: "", token: "" }));
vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: async () => (session.userId ? { id: session.userId, email: "w4-dev-ready@kpss.test" } : null),
  getAuthenticatedUserToken: async () => (session.token ? session.token : null),
}));

// The W4-R session cookie jar (empty here: no causal high-water) and `headers()` outside a request scope.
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

// The BFF code under proof (imported after the mocks are registered; vi.mock is hoisted).
import { getActiveInsight, getDashboardCore, getExamTrend, getProgramStartInfo, getReviewQueueCount } from "@/app/(app)/dashboard-data";
import { readApiServiceClient } from "@/lib/api-edge/read-api-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { getLearnerHomeRoutingCounters, resetLearnerHomeRoutingCounters } from "@/lib/learner-home/routing";
import { getLearnerHomeCompareCounters, resetLearnerHomeCompareCounters, type LearnerHomeCompareCounters } from "@/lib/learner-home/compare";
import { trtToday } from "@/lib/trt-date";

const FIXED_NOW = new Date("2026-07-25T09:00:00.000Z");
const TODAY = "2026-07-25";
const PROGRAM_START = "2026-07-15";
const PREP = "00000000-0000-4000-8000-0000000d4e4d";
const USER_TOKEN = "synthetic-w4-dev-ready-fixture-user-jwt";
const CORE_TO_READ_API = "synthetic-w4-dev-ready-core-to-read-api-credential";
const READ_API_TO = {
  progress: "synthetic-w4-dev-ready-read-api-to-progress-credential",
  planner: "synthetic-w4-dev-ready-read-api-to-planner-credential",
  exams: "synthetic-w4-dev-ready-read-api-to-exams-credential",
  analytics: "synthetic-w4-dev-ready-read-api-to-analytics-credential",
} as const;
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const PROJECTION = LEARNER_HOME_PROJECTION.name;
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
/** The W4-T `afterLearner` seam (set only while the rebuild runs). */
let rebuildHook: ((ctx: { readonly source: string; readonly userId: string; readonly outcome: string }) => Promise<void>) | undefined;

const baseOf = (port: number): string => `http://127.0.0.1:${port}`;

beforeAll(async () => {
  [progressDb, plannerDb, examsDb, analyticsDb, backboneDb, l4] = await Promise.all([
    createTestProgressDatabase(),
    createTestPlannerDatabase(),
    createTestExamsDatabase(),
    createTestAnalyticsDatabase(),
    createTestEventBackbone(), // ONE shared backbone for all four relays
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

  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(USER_TOKEN, { sub: userId, email: "w4-dev-ready@kpss.test", role: "authenticated" });

  progressApp = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w4-dev-ready", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.progress }) },
    verifier,
    repositories: progressRepos,
  });
  plannerApp = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-w4-dev-ready", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.planner }) },
    verifier,
    repository: plannerRepo,
    clock: new MockPlannerClock(TODAY),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });
  examsApp = createExamsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-exams-w4-dev-ready", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.exams }) },
    verifier,
    repository: examsRepo,
  });
  analyticsApp = createAnalyticsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-analytics-w4-dev-ready", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.analytics }) },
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

  // The one stand-in OWNER (besides the mocked Supabase session): the platform's Account / Preparation owner (eligibility +
  // migrated baseline — Spring in reality), not part of any tile's data.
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
    platform: { baseUrl: platform.baseUrl, credential: "synthetic-w4-dev-ready-platform-credential", ...SOURCE_CONFIG },
    progress: { baseUrl: bases.progress, credential: READ_API_TO.progress, ...SOURCE_CONFIG },
    planner: { baseUrl: bases.planner, credential: READ_API_TO.planner, ...SOURCE_CONFIG },
    exams: { baseUrl: bases.exams, credential: READ_API_TO.exams, ...SOURCE_CONFIG },
    analytics: { baseUrl: bases.analytics, credential: READ_API_TO.analytics, ...SOURCE_CONFIG },
    batchSize: 200,
    // local proof: no extra retire delay and no settle wait (the defaults are 0 / 2 s; retire safety is the version write guard)
    rebuild: { retireGraceMs: 0, settleMs: 0, sampleSize: 50 },
    rebuildHooks: { afterLearner: (ctx) => rebuildHook?.(ctx) },
  });

  readServer = createReadApiServer({ sql: l4.sql, serviceAuthCallersJson: JSON.stringify({ core: CORE_TO_READ_API }) });
  const readPort = await readServer.listen(0);

  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.PLANNER_API_BASE_URL = bases.planner;
  process.env.PROGRESS_API_BASE_URL = bases.progress;
  process.env.EXAMS_API_BASE_URL = bases.exams;
  process.env.ANALYTICS_API_BASE_URL = bases.analytics;
  process.env.READ_API_BASE_URL = baseOf(readPort.port);
  process.env.READ_API_SERVICE_SECRET = CORE_TO_READ_API;
  delete process.env.LEARNER_HOME_TILES; // the W4-S DEFAULT: every tile from the read model
  process.env.LEARNER_HOME_COMPARE = "off";
  cookieJar.clear();
  session.userId = userId;
  session.token = USER_TOKEN;

  vi.useFakeTimers({ toFake: ["Date"], now: FIXED_NOW, shouldAdvanceTime: true });
}, 180_000);

afterAll(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  rebuildHook = undefined;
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
  // W7-P isolation (W4-A precedent): progress writes also commit `learner_learning_facts` rows (the Learning facts,
  // pinned in progress-api `learning-fact-producer.test.ts`); this file pins the read-api source relay counts only.
  await progressDb.sql`DELETE FROM domain_outbox WHERE aggregate_type = 'learner_learning_facts'`;
  // W8-P isolation (same precedent): planner writes also commit `learner_planner_facts` rows (the W8 Planner facts,
  // pinned in planner-api `planner-fact-producer.test.ts`); this file pins the read-api source relay counts only.
  await plannerDb.sql`DELETE FROM domain_outbox WHERE aggregate_type = 'learner_planner_facts'`;
  return (
    (await drain("progress", () => progressRelayDrainOnce(progressDb.sql, new ProgressBackbone(backboneDb.sql), opts))) +
    (await drain("planner", () => plannerRelayDrainOnce(plannerDb.sql, new PlannerBackbone(backboneDb.sql), opts))) +
    (await drain("exams", () => examsRelayDrainOnce(examsDb.sql, new ExamsBackbone(backboneDb.sql), opts))) +
    (await drain("analytics", () => analyticsRelayDrainOnce(analyticsDb.sql, new AnalyticsBackbone(backboneDb.sql), opts)))
  );
}

/** The worker's consume duty until nothing is pending for this consumer. Returns the summed outcomes. */
async function consumeAll(): Promise<Record<string, number>> {
  const outcomes: Record<string, number> = {};
  for (let i = 0; i < 100; i++) {
    const pass = await rt.consume();
    for (const [k, v] of Object.entries(pass.byOutcome)) outcomes[k] = (outcomes[k] ?? 0) + v;
    if (Number((await rt.projectionStats()).backbonePending) === 0) return outcomes;
  }
  throw new Error("consumer did not drain");
}

async function ownerSequences(): Promise<Record<string, number>> {
  return {
    "progress.study_sessions": await progressDb.sql.begin((tx) => readStudySessionStreamSequence(tx, userId)),
    "planner.days": await readPlannerStreamSequence(plannerDb.sql, userId),
    "assessment.exams": await readExamsStreamSequence(examsDb.sql, userId),
    "progress.review_items": await readReviewItemStreamSequence(progressDb.sql, userId),
    "analytics.insights": await readInsightStreamSequence(analyticsDb.sql, userId),
  };
}

async function readHome(): Promise<LearnerHomeResponse> {
  const home = await readApiServiceClient.getLearnerHome(userId);
  if (home === null) throw new Error("readApiServiceClient.getLearnerHome returned null (read model unavailable)");
  return home;
}

/** The read model composed directly at one projection version (bypassing the pointer). */
async function tilesAtVersion(version: number): Promise<LearnerHomeResponse["tiles"]> {
  const outcome = await readLearnerHome(l4.sql, userId, { projection: { name: PROJECTION, version }, now: new Date() });
  if (outcome.status !== "ok") throw new Error(`learner fenced at version ${version}`);
  return outcome.response.tiles;
}

function sourcesLiveAt(home: LearnerHomeResponse, sequences: Record<string, number>): boolean {
  return LEARNER_HOME_SOURCE_NAMES.every((source) => {
    const s = home.sources.find((x) => x.source === source);
    return s !== undefined && s.streamState === "LIVE" && s.watermark === sequences[source];
  });
}

function examRequest(date: string, name: string, results: CreateExamRequest["subjectResults"]): CreateExamRequest {
  return { date, name, publisher: "W4 DEV_READY e2e yayınevi", type: "genel_deneme", durationMin: 135, totalQuestions: 120, note: null, subjectResults: results, topicResults: [] };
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

function studySession(date: string, questionCount: number) {
  return progressRepos.studySessions.createStudySession(userId, {
    subjectId: "matematik",
    topicId: "problemler",
    questionCount,
    correct: questionCount - 2,
    wrong: 2,
    blank: 0,
    durationMin: 30,
    date,
  });
}

async function programDay(dayNumber: number): Promise<{ id: string; date: string; tasks: Array<{ id: string; status: string; type: string }> }> {
  const day = await plannerRepo.getProgramDay(userId, dayNumber);
  if (!day) throw new Error(`program day ${dayNumber} missing`);
  return day;
}

interface Dashboard {
  readonly core: Awaited<ReturnType<typeof getDashboardCore>>;
  readonly programStart: Awaited<ReturnType<typeof getProgramStartInfo>>;
  readonly examTrend: Awaited<ReturnType<typeof getExamTrend>>;
  readonly activeInsight: Awaited<ReturnType<typeof getActiveInsight>>;
  readonly reviewQueueCount: Awaited<ReturnType<typeof getReviewQueueCount>>;
}

async function loadDashboard(): Promise<Dashboard> {
  const [core, programStart, examTrend, activeInsight, reviewQueueCount] = await Promise.all([
    getDashboardCore(),
    getProgramStartInfo(),
    getExamTrend(),
    getActiveInsight(),
    getReviewQueueCount(),
  ]);
  return { core, programStart, examTrend, activeInsight, reviewQueueCount };
}

/** The pure fan-out (the W4-S explicit rollback value: no tile routed), comparison off. */
async function fanOutDashboard(): Promise<Dashboard> {
  process.env.LEARNER_HOME_TILES = "";
  process.env.LEARNER_HOME_COMPARE = "off";
  try {
    return await loadDashboard();
  } finally {
    delete process.env.LEARNER_HOME_TILES;
  }
}

/**
 * One dashboard load at the W4-S DEFAULT with the W4-P comparison ON. Asserts every tile was served by the read model and
 * that the background comparison of that load completed with ZERO non-allowlisted mismatches (no warming, no unavailable;
 * the only allowed difference is the W4-O review double count). Returns the dashboard.
 */
async function readModelDashboardWithCleanCompare(): Promise<Dashboard> {
  delete process.env.LEARNER_HOME_TILES;
  resetLearnerHomeRoutingCounters();
  resetLearnerHomeCompareCounters();
  process.env.LEARNER_HOME_COMPARE = "on";
  const dashboard = await loadDashboard();
  const routing = getLearnerHomeRoutingCounters();
  for (const name of LEARNER_HOME_TILE_NAMES) {
    expect(routing[name], `routing ${name}`).toEqual({ readModel: 1, fallbackUnavailable: 0, fallbackWarming: 0, fallbackBehind: 0 });
  }
  await vi.waitFor(() => expect(getLearnerHomeCompareCounters().runs.completed + getLearnerHomeCompareCounters().runs.failed).toBe(1), {
    timeout: 30_000,
    interval: 50,
  });
  process.env.LEARNER_HOME_COMPARE = "off";
  const compare: LearnerHomeCompareCounters = getLearnerHomeCompareCounters();
  expect(compare.runs).toEqual({ started: 1, completed: 1, skippedDayBoundary: 0, failed: 0 });
  for (const name of LEARNER_HOME_TILE_NAMES) {
    const c = compare.tiles[name];
    expect(c.samples, `compare samples ${name}`).toBe(1);
    expect([c.mismatches, c.warming, c.unavailable, c.fanOutUnavailable], `compare ${name}`).toEqual([0, 0, 0, 0]);
    expect(c.allowed, `compare allowed ${name}`).toBe(name === "reviewQueueCount" ? 1 : 0);
  }
  return dashboard;
}

/** The dashboard served by the read model equals the fan-out; the one documented difference is the review double count. */
async function expectDashboardEqualsFanOut(readModel: Dashboard): Promise<void> {
  const fanOut = await fanOutDashboard();
  const due = await progressServiceClient.getDueReviews(USER_TOKEN);
  const overdue = (due?.items ?? []).filter((i) => i.nextReviewDate < TODAY).length;
  expect(readModel.core).toEqual(fanOut.core);
  expect(readModel.programStart).toEqual(fanOut.programStart);
  expect(readModel.examTrend).toEqual(fanOut.examTrend);
  expect(readModel.activeInsight).toEqual(fanOut.activeInsight);
  // W4-O documented difference 1: the read model counts each due item once; the fan-out adds the overdue subset again.
  expect(readModel.reviewQueueCount).toBe(due?.items.length);
  expect(fanOut.reviewQueueCount).toBe((readModel.reviewQueueCount ?? 0) + overdue);
  expect(overdue).toBeGreaterThan(0); // non-vacuity: the difference is exercised
}

// ---------------------------------------------------------------------------------------------------------------------
// The proof
// ---------------------------------------------------------------------------------------------------------------------

describe("Wave 4 DEV_READY — all owners → relays → read-api worker → read route → BFF dashboard (W4-S default), then a W4-T rebuild", () => {
  it("serves every tile from the read model with a clean comparison, rebuilds to v2 under live writes, switches, retires — dashboard equal throughout", async () => {
    expect(trtToday()).toBe(TODAY);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const progressProvider = new InMemoryPlannerProgressProvider();

    // ---- 1. ROUND 1 of real owner writes (before the learner has any baseline) --------------------------------------
    expect(await plannerRepo.ensureProvisioned(userId, PROGRAM_START, curriculum)).toMatchObject({ status: "provisioned" });
    const d4 = await programDay(4);
    const d5 = await programDay(5);
    const d6 = await programDay(6);
    const d7 = await programDay(7);
    const d9 = await programDay(9);
    const d10 = await programDay(10);
    await plannerRepo.setTaskStatus(userId, d4.tasks[0].id, { status: "tamamlandi" });
    await plannerRepo.carryOverPendingTasks(userId, d5.date, progressProvider);
    await plannerRepo.setTaskStatus(userId, d6.tasks[0].id, { status: "tamamlandi" });
    await plannerRepo.setTaskStatus(userId, d7.tasks[0].id, { status: "iptal", cancelNote: "W4 DEV_READY e2e — iptal" });
    await plannerRepo.declareRestDay(userId, d9.id);
    await plannerRepo.setTaskStatus(userId, d10.tasks[0].id, { status: "tamamlandi" });

    const sBefore = await studySession("2026-07-17", 10);
    const sDay5 = await studySession("2026-07-19", 20);
    await studySession("2026-07-21", 15);
    await studySession("2026-07-24", 30);
    await studySession("2026-07-26", 12);

    const sr = (topicId: string, nextReviewDate: string) => progressRepos.sr.createSrItem(userId, { refType: "konu", topicId, nextReviewDate });
    const srProblemler = await sr("problemler", "2026-07-20");
    await sr("paragraf", "2026-07-21");
    await sr("sozcukte-anlam", "2026-07-23");
    await sr("cumlede-anlam", "2026-07-24");
    await sr("dil-bilgisi", TODAY);
    await sr("kesirler", "2026-07-30");

    await examsRepo.createExam(userId, examRequest("2026-07-10", "A", [{ subjectId: "turkce", correct: 20, wrong: 8, blank: 2 }]));
    await examsRepo.createExam(userId, examRequest("2026-07-18", "B", [{ subjectId: "turkce", correct: 24, wrong: 4, blank: 2 }, { subjectId: "matematik", correct: 15, wrong: 12, blank: 3 }]));
    const examC = await examsRepo.createExam(userId, examRequest("2026-07-22", "C", [{ subjectId: "turkce", correct: 26, wrong: 4, blank: 0 }]));

    expect(await insightsRepo.reconcileInsights(userId, { signals: [signal("x", "kritik"), signal("y", "uyari"), signal("z", "bilgi")], evaluatedTopicIds: ["x", "y", "z"] })).toEqual({ created: 3, resolved: 0 });

    // ---- 2. relays → backbone → the read-api WORKER (real runProjectionLoop: consume + unattended bootstrap sweep) ----
    expect(await relayAll()).toBeGreaterThan(90);
    const round1 = await ownerSequences();
    const controller = new AbortController();
    const outcomes: Record<string, number> = {};
    let passes = 0;
    const summary = await runProjectionLoop({
      signal: controller.signal,
      consume: async () => {
        const pass = await rt.consume();
        for (const [k, v] of Object.entries(pass.byOutcome)) outcomes[k] = (outcomes[k] ?? 0) + v;
        passes += 1;
        if (sourcesLiveAt(await readHome(), round1) || passes > 200) controller.abort();
        return pass;
      },
      bootstrapTargets: rt.bootstrapTargets,
      projectionStats: () => rt.projectionStats(),
      bootstrapIntervalMs: 1,
      idleSleepMs: 5,
    });
    expect(passes, "worker passes until every source is LIVE").toBeLessThanOrEqual(200);
    expect(summary.bootstrapFailures).toBe(0);
    expect(summary.bootstrapped).toBeGreaterThanOrEqual(RUNTIME_SOURCE_NAMES.length);
    expect(outcomes.BUFFERED_WARMING ?? 0).toBeGreaterThan(90);
    expect(outcomes.QUARANTINED ?? 0).toBe(0);

    // ---- 3. ROUND 2 of real owner writes, delivered LIVE by the worker's consume duty -------------------------------
    const today = await programDay(11);
    expect(today.date).toBe(TODAY);
    expect(await plannerRepo.carryOverPendingTasks(userId, d10.date, progressProvider)).toBeGreaterThan(0);
    await plannerRepo.appendTask(userId, TODAY, { type: "soru_cozumu", title: "W4 DEV_READY e2e — ek soru çözümü", subjectKey: "matematik", topicKey: "problemler", targetQuestions: 40, date: TODAY });
    await plannerRepo.setTaskStatus(userId, today.tasks[0].id, { status: "tamamlandi" });
    await studySession(TODAY, 25);
    await progressRepos.studySessions.updateStudySession(userId, { id: sDay5.summary.id, subjectId: "matematik", topicId: "problemler", questionCount: 22, correct: 20, wrong: 2, blank: 0, durationMin: 30 });
    await progressRepos.studySessions.deleteStudySession(userId, sBefore.summary.id);
    await progressRepos.sr.recordReview(userId, srProblemler.id, "hatirladim", TODAY);
    await examsRepo.createExam(userId, examRequest("2026-07-24", "D", [{ subjectId: "turkce", correct: 28, wrong: 0, blank: 2 }, { subjectId: "matematik", correct: 20, wrong: 8, blank: 2 }]));
    expect(await examsRepo.deleteExam(userId, examC.id)).toBe(true);
    const [kritik] = await analyticsDb.sql`SELECT id::text AS id FROM insights WHERE user_id = ${userId}::uuid AND topic_id = 'x'`;
    expect(await insightsRepo.archiveInsight(userId, String(kritik.id))).toBe(true);

    expect(await relayAll()).toBeGreaterThan(0);
    const live = await consumeAll();
    expect(Object.keys(live).every((o) => o === "APPLIED" || o === "BUFFERED_GAP"), JSON.stringify(live)).toBe(true);
    expect(live.APPLIED ?? 0).toBeGreaterThan(0);

    const home = await readHome();
    expect(home).toMatchObject({ userId, preparationId: PREP, today: TODAY, projectionVersion: 1 });
    expect(sourcesLiveAt(home, await ownerSequences())).toBe(true);
    for (const name of LEARNER_HOME_TILE_NAMES) expect(home.tiles[name].status, name).toBe("ready");

    // ---- 4. the W4-S default: every tile from the read model, comparison clean, dashboard = fan-out -----------------
    const before = await readModelDashboardWithCleanCompare();
    await expectDashboardEqualsFanOut(before);
    // non-vacuity: the fixture exercises every tile's non-empty branch
    expect(before.core.todayTasks.length).toBeGreaterThan(1);
    expect(before.core.weekSummary?.tasksCarried).toBeGreaterThan(0);
    expect(before.core.atRiskTopics).toHaveLength(3);
    expect(before.core.disciplineScore).not.toBeNull();
    expect(before.core.streak).toBe(6);
    expect(before.examTrend).toEqual({ latestNet: 28 + 20 - 2, previousNet: 24 - 1 + 15 - 3 });
    expect(before.activeInsight?.severity).toBe("uyari");
    expect(before.reviewQueueCount).toBe(4);

    // ---- 5. W4-T: rebuild v1 → v2 while real owner writes keep arriving (dual-apply) ---------------------------------
    const started = await rt.rebuild.start();
    expect(started).toMatchObject({ outcome: "STARTED", status: { projectionName: PROJECTION, fromVersion: 1, toVersion: 2, state: "SNAPSHOTTING" } });

    const servedDuringRebuild: number[] = [];
    const midRebuild: Record<string, number> = {};
    let midWrites = 0;
    let midPublished = 0;
    rebuildHook = async (ctx) => {
      servedDuringRebuild.push((await readHome()).projectionVersion);
      // once, right after the learner's study-session snapshot into v2 (exams not yet snapshotted there):
      if (ctx.source !== STUDY_SESSIONS_SOURCE_NAME || ctx.userId !== userId || midWrites > 0) return;
      midWrites += 1;
      expect(ctx.outcome).toBe("ATTACHED");
      await studySession(TODAY, 18); // v2 study sessions are attached → applied live in v2
      await examsRepo.createExam(userId, examRequest(TODAY, "E", [{ subjectId: "turkce", correct: 27, wrong: 0, blank: 3 }, { subjectId: "matematik", correct: 28, wrong: 0, blank: 2 }])); // v2 exams not yet → buffered, its snapshot covers it
      midPublished = await relayAll();
      for (const [k, v] of Object.entries(await consumeAll())) midRebuild[k] = (midRebuild[k] ?? 0) + v;
    };
    const done = await rt.rebuild.run();
    rebuildHook = undefined;

    expect(midWrites).toBe(1);
    // the session commits `study.session.completed` v2 (an occurrence event read-api does not project) and
    // `study.session.changed` v1; the exam commits `assessment.exam.changed` v1
    expect(midPublished).toBe(3);
    expect(midRebuild).toEqual({ APPLIED: 2, "dual.APPLIED": 1, "dual.BUFFERED_WARMING": 1 });
    expect(servedDuringRebuild.length).toBe(RUNTIME_SOURCE_NAMES.length);
    expect(new Set(servedDuringRebuild)).toEqual(new Set([1])); // v1 is served until the switch
    expect(done).toMatchObject({ state: "SWITCHED", errorCode: null, fromVersion: 1, toVersion: 2 });
    for (const source of RUNTIME_SOURCE_NAMES) {
      expect(done?.sources[source], source).toMatchObject({ state: "COMPLETE", learnersAttached: 1, learnersSkipped: 0, learnersFailed: 0, errorCode: null });
      expect(done?.validation?.bySource[source], source).toMatchObject({ comparableLearners: 1, missingInNext: 0, inFlight: 0, blockedInNext: 0 });
      expect(done?.validation?.bySource[source].rowsNext, source).toBe(done?.validation?.bySource[source].rowsCurrent);
    }
    expect(done?.validation).toMatchObject({ passed: true, sampled: 1, sampleEqual: 1, sampleMismatches: 0, sampleInFlight: 0, errorCode: null });
    expect(await readProjectionPointer(l4.sql, PROJECTION, 1)).toMatchObject({ activeVersion: 2, previousVersion: 1, rebuildId: started.status.rebuildId });
    expect(await rt.rebuild.switchActive()).toMatchObject({ outcome: "ALREADY_SWITCHED" });

    // ---- 6. after the switch: the route serves v2, v1 ≡ v2, dashboard (read model) = fan-out, comparison clean ------
    const switchedHome = await readHome();
    expect(switchedHome.projectionVersion).toBe(2);
    expect(sourcesLiveAt(switchedHome, await ownerSequences())).toBe(true);
    expect(await tilesAtVersion(2)).toEqual(await tilesAtVersion(1));
    expect(switchedHome.tiles).toEqual(await tilesAtVersion(1));
    expect(await rt.projectionStats()).toMatchObject({ projectionVersion: 2 });

    const afterSwitch = await readModelDashboardWithCleanCompare();
    await expectDashboardEqualsFanOut(afterSwitch);
    // the mid-rebuild writes are visible: exam E is the latest, D the previous; today's study sessions moved nothing else
    expect(afterSwitch.examTrend).toEqual({ latestNet: 27 + 28, previousNet: 28 + 20 - 2 });
    expect(afterSwitch.core.todayTasks).toEqual(before.core.todayTasks);
    expect(afterSwitch.core.atRiskTopics).toEqual(before.core.atRiskTopics);
    expect(afterSwitch.activeInsight).toEqual(before.activeInsight);
    expect(afterSwitch.reviewQueueCount).toBe(before.reviewQueueCount);

    // ---- 7. retire v1, then a post-retire write lands in v2 ONLY and the dashboard still equals the fan-out ---------
    expect(await rt.rebuild.retire()).toMatchObject({ outcome: "RETIRED", status: { state: "RETIRED" } });
    const v1Gone = await tilesAtVersion(1);
    for (const name of LEARNER_HOME_TILE_NAMES) expect(v1Gone[name], `v1 ${name} after retire`).toEqual({ status: "warming" });

    await examsRepo.createExam(userId, examRequest(TODAY, "F", [{ subjectId: "turkce", correct: 30, wrong: 0, blank: 0 }]));
    expect(await relayAll()).toBe(1);
    expect(await consumeAll()).toEqual({ APPLIED: 1 }); // no `dual.*`: v1 is no longer a target

    const retiredHome = await readHome();
    expect(retiredHome.projectionVersion).toBe(2);
    expect(sourcesLiveAt(retiredHome, await ownerSequences())).toBe(true);
    const afterRetire = await readModelDashboardWithCleanCompare();
    await expectDashboardEqualsFanOut(afterRetire);
    expect(afterRetire.examTrend).toEqual({ latestNet: 30, previousNet: 27 + 28 });
    expect(await rt.rebuild.status()).toMatchObject({ state: "RETIRED", rebuildId: started.status.rebuildId });

    // ---- 8. nothing logged a mismatch / unavailable / failure, and no logged line carries the learner id ------------
    const lines = warn.mock.calls.map((args) => args.map(String).join(" "));
    expect(lines.filter((l) => /learner_home\.compare\.(mismatch|unavailable|failed)/.test(l))).toEqual([]);
    expect(lines.filter((l) => l.toLowerCase().includes(userId.toLowerCase()))).toEqual([]);
    warn.mockRestore();
  }, 300_000);
});
