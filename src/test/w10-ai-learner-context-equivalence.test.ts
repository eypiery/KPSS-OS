/**
 * W10-P — EQUIVALENCE PROOF of the AI Learner-Context read model (WAVE10_EXECUTION_BRIEF §4 "W10-P" Tests → Equivalence,
 * §3.7 risk 4, D-W10-13, D-W10-19): for ONE deterministic fixture learner on a FIXED clock, the read path
 *
 *   real owner writes (Planner provisioning + task status / carry-over / appended task, Progress study sessions + review
 *     items, Exams create / delete)
 *   → each owner's `domain_outbox` (same transaction) → each owner's EXISTING relay → ONE shared `event_backbone`
 *   → the composed read-api runtime (consume → WARMING gap buffer → historical bootstrap through every owner's REAL
 *     snapshot route → live events) → L4
 *   → the REAL read-api HTTP server with `aiLearnerContextEnabled` (`GET /v1/internal/ai-learner-context`, caller `ai-api`)
 *   → the REAL ai-api consumer client (`createReadApiAiContextClient` over `owner-http.ts`, W10-A2)
 *
 * yields, field by field, the SAME values as the legacy owner reads the ai-api `owner` source (and Core today) uses:
 * progress `ai-context` with the same `today` (`getAiContext(userId, today)`), planner today (`getToday(userId, today)`)
 * and exams `ai-context` with the coach limit 5 (`getAiContext(userId, 5)`) — each called on the owner's real PostgreSQL
 * repository, the exact function its internal route returns. Per-learner field values and watermarks only: NEVER an
 * exact relay or backbone row count (W7-P added learning facts to the progress relay; W7 §3.2 precedent).
 *
 * Each v1 field is proven exact here, so none is left out of v1:
 *  - todayActivity / studySummary: Σ `question_count` = Σ (correct + wrong + blank) (the owner CHECK), Σ `duration_min` =
 *    Σ `duration_seconds / 60` (the projector stores `durationMin * 60`), the study date = `completed_at` at 00:00 UTC;
 *    studySummary is ALL-TIME under the legacy label 14 (a session months before `today` is counted);
 *  - dueReviewsCount: `aktif` items with `next_review_date <= today`;
 *  - todayProgram: the day dated today and its tasks by `sort_order`, then id — incl. carried tasks that TIE a native
 *    `sort_order` (the daily close keeps the source's order);
 *  - recentExams: newest first by date then creation instant, net = Σ subject nets (two-decimal exact).
 *
 * Two describes (WAVE10 §3.4a live-PG lane):
 *  - the DEFAULT describe runs on the owners' own test helpers (embedded PGlite unless a `TEST_*_DATABASE_URL` is set);
 *  - the LIVE describe runs the same proof on PostgreSQL 17 in scratch databases it creates and drops, plus the snapshot
 *    claim (a write committed by another connection DURING a read is invisible to that read). It runs only with
 *    `W10_LIVE_PG_REQUIRED=1`; then a missing or unreachable `W10_LIVE_PG_URL` FAILS in `beforeAll` (never a skip). Unset,
 *    it is skipped, and that skip is evidence of nothing:
 *
 *      W10_LIVE_PG_REQUIRED=1 W10_LIVE_PG_URL=<PG17 admin URL> npx vitest run src/test/w10-ai-learner-context-equivalence.test.ts --reporter=json
 *
 * Clock: the read server's clock is pinned at 2026-07-25T09:00:00Z (12:00 in Europe/Istanbul — the same calendar date in
 * UTC and TRT); the Planner clock and every owner `today` are the same date. Placement: a root test (`src/test/`), because a
 * service test must not import another service. Synthetic learner and credentials only.
 */

import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier, type HttpServer } from "@kpss/service-core";
import { AI_LEARNER_CONTEXT_ROUTE_PATH, AI_LEARNER_CONTEXT_SOURCE_NAMES, isGetAiLearnerContextResponse, type CreateExamRequest } from "@kpss/contracts";
// --- Progress (study sessions + review items) ---
import { createTestProgressDatabase } from "../../services/progress-api/src/__tests__/test-pg-helper.js";
import { createTestEventBackbone } from "../../services/progress-api/src/__tests__/test-backbone-helper.js";
import { runProgressMigrations } from "../../services/progress-api/src/db/migrate.js";
import { runEventBackboneMigrations } from "../../services/progress-api/src/events/backbone-migrate.js";
import { createPostgresProgressRepositories } from "../../services/progress-api/src/adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../../services/progress-api/src/domain/types.js";
import { createProgressApp, type ProgressAppInstance } from "../../services/progress-api/src/app.js";
import { relayDrainOnce as progressRelayDrainOnce } from "../../services/progress-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as ProgressBackbone } from "../../services/progress-api/src/events/postgres-event-backbone.js";
import { readReviewItemStreamSequence } from "../../services/progress-api/src/events/review-item-stream.js";
import { readStudySessionStreamSequence } from "../../services/progress-api/src/events/study-session-stream.js";
// --- Planner ---
import { createTestPlannerDatabase } from "../../services/planner-api/src/__tests__/test-pg-helper.js";
import { runPlannerMigrations } from "../../services/planner-api/src/db/migrate.js";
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
import { createTestExamsDatabase } from "../../services/exams-api/src/__tests__/test-pg-helper.js";
import { runExamsMigrations } from "../../services/exams-api/src/db/migrate.js";
import { PostgresExamsRepository } from "../../services/exams-api/src/adapters/postgres-exams-repository.js";
import { createExamsApp, type ExamsAppInstance } from "../../services/exams-api/src/app.js";
import { relayDrainOnce as examsRelayDrainOnce } from "../../services/exams-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as ExamsBackbone } from "../../services/exams-api/src/events/postgres-event-backbone.js";
import { readExamsStreamSequence } from "../../services/exams-api/src/events/exams-stream.js";
// --- Read API ---
import { runReadApiMigrations } from "../../services/read-api/src/db/migrate.js";
import { composeReadApiRuntime, type ReadApiRuntime } from "../../services/read-api/src/runtime/composition.js";
import { createReadApiServer } from "../../services/read-api/src/server/read-api-server.js";
import { readAiLearnerContext } from "../../services/read-api/src/projection/ai-learner-context-read-model.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../services/read-api/src/sources/preparation-baseline-client.js";
import { json, startTestOwner, type TestOwner } from "../../services/read-api/src/__tests__/source-test-server.js";
import { createTestL4Database } from "../../services/read-api/src/__tests__/test-db.js";
// --- ai-api: the real consumer of the route (W10-A2) ---
import { createOwnerHttpClient } from "../../services/ai-api/src/sources/owner-http.js";
import { createReadApiAiContextClient } from "../../services/ai-api/src/sources/read-api-ai-context-client.js";

const LIVE_REQUIRED = process.env.W10_LIVE_PG_REQUIRED === "1";
const LIVE_URL = process.env.W10_LIVE_PG_URL;

const FIXED_NOW = new Date("2026-07-25T09:00:00.000Z");
const TODAY = "2026-07-25";
const PROGRAM_START = "2026-07-15";
const PREP = "00000000-0000-4000-8000-0000000a1e10";
const USER_TOKEN = "synthetic-w10p-fixture-user-jwt";
const AI_API_TO_READ_API = "synthetic-w10p-ai-api-to-read-api-credential";
const CORE_TO_READ_API = "synthetic-w10p-core-to-read-api-credential";
const READ_API_TO = {
  progress: "synthetic-w10p-read-api-to-progress-credential",
  planner: "synthetic-w10p-read-api-to-planner-credential",
  exams: "synthetic-w10p-read-api-to-exams-credential",
  analytics: "synthetic-w10p-read-api-to-analytics-credential",
} as const;
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };

// ---------------------------------------------------------------------------------------------------------------------
// Engines: the five databases of the proof (three owners, the shared backbone, the L4 store)
// ---------------------------------------------------------------------------------------------------------------------

interface Engines {
  readonly progress: postgres.Sql;
  readonly planner: postgres.Sql;
  readonly exams: postgres.Sql;
  readonly backbone: postgres.Sql;
  readonly l4: postgres.Sql;
  /** True when every database is a real PostgreSQL server reached over separate connections (the snapshot claim). */
  readonly live: boolean;
  close(): Promise<void>;
}

/** The owners' own test helpers (embedded PGlite unless a `TEST_*_DATABASE_URL` is set). */
async function helperEngines(): Promise<Engines> {
  const [progress, planner, exams, backbone, l4] = await Promise.all([
    createTestProgressDatabase(),
    createTestPlannerDatabase(),
    createTestExamsDatabase(),
    createTestEventBackbone(),
    createTestL4Database(),
  ]);
  return {
    progress: progress.sql,
    planner: planner.sql,
    exams: exams.sql,
    backbone: backbone.sql,
    l4: l4.sql,
    live: false,
    close: async () => {
      await Promise.allSettled([progress.close(), planner.close(), exams.close(), backbone.close(), l4.close()]);
    },
  };
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/** PostgreSQL 17 scratch databases on the admin URL (created here, dropped on close), each with its owner's real migration. */
async function liveEngines(adminUrl: string): Promise<Engines> {
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
  expect(Number(version.split(".")[0])).toBeGreaterThanOrEqual(17);
  const suffix = randomBytes(4).toString("hex");
  const names = { progress: `w10p_progress_${suffix}`, planner: `w10p_planner_${suffix}`, exams: `w10p_exams_${suffix}`, backbone: `w10p_backbone_${suffix}`, l4: `w10p_l4_${suffix}` };
  const created: string[] = [];
  const conns: postgres.Sql[] = [];
  const open = (name: string, max: number): postgres.Sql => {
    const sql = postgres(withDatabase(adminUrl, name), { max, onnotice: () => undefined, connect_timeout: 10, prepare: false });
    conns.push(sql);
    return sql;
  };
  const close = async (): Promise<void> => {
    await Promise.allSettled(conns.map((c) => c.end({ timeout: 2 })));
    for (const name of created) await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).catch(() => undefined);
    await admin.end({ timeout: 2 });
  };
  try {
    for (const name of Object.values(names)) {
      await admin.unsafe(`CREATE DATABASE ${name}`);
      created.push(name);
    }
    const engines: Engines = {
      progress: open(names.progress, 5),
      planner: open(names.planner, 5),
      exams: open(names.exams, 5),
      backbone: open(names.backbone, 8),
      l4: open(names.l4, 16),
      live: true,
      close,
    };
    await runProgressMigrations(engines.progress);
    await runPlannerMigrations(engines.planner);
    await runExamsMigrations(engines.exams);
    await runEventBackboneMigrations(engines.backbone);
    await runReadApiMigrations(engines.l4);
    return engines;
  } catch (error) {
    await close();
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The harness: real owner apps + relays + the read-api runtime + the read server (AI route on) over the given engines
// ---------------------------------------------------------------------------------------------------------------------

interface Harness {
  readonly userId: string;
  readonly e: Engines;
  readonly progressRepos: ProgressRepositories;
  readonly plannerRepo: PostgresPlannerRepository;
  readonly examsRepo: PostgresExamsRepository;
  readonly rt: ReadApiRuntime;
  readonly readBase: string;
  close(): Promise<void>;
}

const baseOf = (port: number): string => `http://127.0.0.1:${port}`;

async function startHarness(e: Engines): Promise<Harness> {
  const userId = randomUUID(); // random per run so a persistent database never mixes runs; the fixture CONTENT is fixed
  // A persistent owner DB may hold unrelated pending rows from other runs: start from empty queues.
  await e.progress`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  await e.planner`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  await e.exams`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;

  const progressRepos = createPostgresProgressRepositories(e.progress);
  const plannerRepo = new PostgresPlannerRepository(e.planner);
  const examsRepo = new PostgresExamsRepository(e.exams);
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(USER_TOKEN, { sub: userId, email: "w10p-fixture@kpss.test", role: "authenticated" });

  // The REAL owner HTTP services; each Stage-1 registry knows the read-api caller (snapshot routes).
  const progressApp: ProgressAppInstance = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w10p-e2e", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.progress }) },
    verifier,
    repositories: progressRepos,
  });
  const plannerApp: PlannerAppInstance = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-w10p-e2e", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.planner }) },
    verifier,
    repository: plannerRepo,
    clock: new MockPlannerClock(TODAY),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: new CanonicalPlannerCurriculumProvider(),
  });
  const examsApp: ExamsAppInstance = createExamsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-exams-w10p-e2e", serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO.exams }) },
    verifier,
    repository: examsRepo,
  });
  const [progressPort, plannerPort, examsPort] = await Promise.all([progressApp.server.listen(0), plannerApp.server.listen(0), examsApp.server.listen(0)]);

  // The only stand-in: the Account / Preparation owner (eligibility + migrated baseline), not part of any field's data. The
  // analytics destination points here too: this proof never bootstraps or relays insights (the AI context reads none).
  const platform: TestOwner = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const id = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId: id, eligible: true });
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId: id, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });

  const rt = composeReadApiRuntime({
    l4: e.l4,
    backbone: e.backbone,
    platform: { baseUrl: platform.baseUrl, credential: "synthetic-w10p-e2e-platform-credential", ...SOURCE_CONFIG },
    progress: { baseUrl: baseOf(progressPort.port), credential: READ_API_TO.progress, ...SOURCE_CONFIG },
    planner: { baseUrl: baseOf(plannerPort.port), credential: READ_API_TO.planner, ...SOURCE_CONFIG },
    exams: { baseUrl: baseOf(examsPort.port), credential: READ_API_TO.exams, ...SOURCE_CONFIG },
    analytics: { baseUrl: platform.baseUrl, credential: READ_API_TO.analytics, ...SOURCE_CONFIG },
    batchSize: 200,
  });

  // The REAL read-api server with the AI route ON (the flag the entry passes), its clock pinned.
  const readServer: HttpServer = createReadApiServer({
    sql: e.l4,
    serviceAuthCallersJson: JSON.stringify({ core: CORE_TO_READ_API, "ai-api": AI_API_TO_READ_API }),
    aiLearnerContextEnabled: true,
    now: () => FIXED_NOW,
  });
  const readPort = await readServer.listen(0);

  return {
    userId,
    e,
    progressRepos,
    plannerRepo,
    examsRepo,
    rt,
    readBase: baseOf(readPort.port),
    close: async () => {
      await Promise.allSettled([progressApp.close(), plannerApp.close(), examsApp.close(), platform.close(), readServer.close()]);
    },
  };
}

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

/** Every owner's EXISTING relay over the ONE shared backbone; returns how much was published (asserted > 0 only). */
async function relayAll(h: Harness): Promise<number> {
  const opts = { batchSize: 200 };
  return (
    (await drain("progress", () => progressRelayDrainOnce(h.e.progress, new ProgressBackbone(h.e.backbone), opts))) +
    (await drain("planner", () => plannerRelayDrainOnce(h.e.planner, new PlannerBackbone(h.e.backbone), opts))) +
    (await drain("exams", () => examsRelayDrainOnce(h.e.exams, new ExamsBackbone(h.e.backbone), opts)))
  );
}

async function consumeAll(h: Harness): Promise<Record<string, number>> {
  const outcomes: Record<string, number> = {};
  for (let i = 0; i < 100; i++) {
    const pass = await h.rt.consume();
    for (const [k, v] of Object.entries(pass.byOutcome)) outcomes[k] = (outcomes[k] ?? 0) + v;
    if (Number((await h.rt.projectionStats()).backbonePending) === 0) return outcomes;
  }
  throw new Error("consumer did not drain");
}

/** Each owner's authoritative stream sequence of the learner, per AI source. */
async function ownerSequences(h: Harness): Promise<Record<string, number>> {
  return {
    "progress.study_sessions": await h.e.progress.begin((tx) => readStudySessionStreamSequence(tx, h.userId)),
    "planner.days": await readPlannerStreamSequence(h.e.planner, h.userId),
    "assessment.exams": await readExamsStreamSequence(h.e.exams, h.userId),
    "progress.review_items": await readReviewItemStreamSequence(h.e.progress, h.userId),
  };
}

/** The route over HTTP as the REAL ai-api consumer client sees it; null (its "unusable") fails the test. */
async function readContext(h: Harness) {
  const client = createReadApiAiContextClient(createOwnerHttpClient({ baseUrl: h.readBase, credential: AI_API_TO_READ_API, timeoutMs: 10_000 }));
  const ctx = await client.getAiLearnerContext(h.userId);
  if (ctx === null) throw new Error("the ai-api read-api client answered null (route unusable)");
  expect(isGetAiLearnerContextResponse(ctx)).toBe(true);
  return ctx;
}

function examRequest(date: string, name: string, type: CreateExamRequest["type"], results: CreateExamRequest["subjectResults"]): CreateExamRequest {
  return { date, name, publisher: "W10-P e2e yayınevi", type, durationMin: 135, totalQuestions: 120, note: null, subjectResults: results, topicResults: [] };
}

// ---------------------------------------------------------------------------------------------------------------------
// The proof (shared by both describes)
// ---------------------------------------------------------------------------------------------------------------------

async function proveEquivalence(h: Harness): Promise<void> {
  const { userId, progressRepos, plannerRepo, examsRepo, rt } = h;
  const progressProvider = new InMemoryPlannerProgressProvider();
  const programDay = async (n: number) => {
    const d = await plannerRepo.getProgramDay(userId, n);
    if (!d) throw new Error(`program day ${n} missing`);
    return d;
  };

  // ---- 1. ROUND 1 of real owner writes (before the learner has any baseline) -----------------------------------------
  expect(await plannerRepo.ensureProvisioned(userId, PROGRAM_START, new CanonicalPlannerCurriculumProvider())).toMatchObject({ status: "provisioned" });
  const d10 = await programDay(10);
  expect(d10.date).toBe("2026-07-24");
  await plannerRepo.setTaskStatus(userId, d10.tasks[0].id, { status: "tamamlandi" });

  const session = (date: string, questionCount: number, wrong: number, blank: number, durationMin: number) =>
    progressRepos.studySessions.createStudySession(userId, {
      subjectId: "matematik",
      topicId: "problemler",
      questionCount,
      correct: questionCount - wrong - blank,
      wrong,
      blank,
      durationMin,
      date,
    });
  await session("2026-03-02", 40, 6, 4, 75); // months before today: only the ALL-TIME summary counts it
  const sOld = await session("2026-07-10", 20, 2, 1, 30);
  const sYesterday = await session("2026-07-24", 30, 3, 0, 45);
  await session(TODAY, 12, 1, 1, 20);
  await session("2026-07-26", 9, 0, 0, 10); // tomorrow: all-time only, never today

  const sr = (topicId: string, nextReviewDate: string) => progressRepos.sr.createSrItem(userId, { refType: "konu", topicId, nextReviewDate });
  const srOverdue = await sr("problemler", "2026-07-20");
  await sr("paragraf", "2026-07-22");
  await sr("dil-bilgisi", TODAY);
  await sr("kesirler", "2026-07-30");

  await examsRepo.createExam(userId, examRequest("2026-06-01", "A", "genel_deneme", [{ subjectId: "turkce", correct: 20, wrong: 8, blank: 2 }]));
  await examsRepo.createExam(userId, examRequest("2026-07-01", "B", "gy_brans", [{ subjectId: "turkce", correct: 24, wrong: 4, blank: 2 }, { subjectId: "matematik", correct: 15, wrong: 12, blank: 3 }]));
  const examC = await examsRepo.createExam(userId, examRequest("2026-07-10", "C", "genel_deneme", [{ subjectId: "turkce", correct: 26, wrong: 4, blank: 0 }]));
  await examsRepo.createExam(userId, examRequest("2026-07-18", "D1", "gk_brans", [{ subjectId: "tarih", correct: 18, wrong: 4, blank: 5 }]));
  await examsRepo.createExam(userId, examRequest("2026-07-18", "D2", "genel_deneme", [{ subjectId: "cografya", correct: 14, wrong: 8, blank: 0 }, { subjectId: "turkce", correct: 30, wrong: 0, blank: 0 }]));
  await examsRepo.createExam(userId, examRequest("2026-07-20", "E", "konu_denemesi", [{ subjectId: "matematik", correct: 10, wrong: 0, blank: 0 }]));

  // ---- 2. relay + consume: no baseline yet, so everything is buffered; the route answers `warming` ------------------
  expect(await relayAll(h)).toBeGreaterThan(0);
  const buffered = await consumeAll(h);
  expect(buffered.BUFFERED_WARMING ?? 0).toBeGreaterThan(0);
  expect(buffered.QUARANTINED ?? 0).toBe(0);
  const cold = await readContext(h);
  expect(cold).toEqual({
    status: "warming",
    preparationId: null,
    projectionVersion: 1,
    today: TODAY,
    sources: AI_LEARNER_CONTEXT_SOURCE_NAMES.map((source) => ({ source, watermark: 0, freshness: "warming" })),
  });

  // ---- 3. historical bootstrap through every owner's REAL snapshot route (one source first: still warming) -----------
  expect(await rt.plannerOrchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });
  const partial = await readContext(h);
  expect(partial).toMatchObject({ status: "warming", preparationId: PREP });
  expect(partial.sources.find((s) => s.source === "planner.days")?.freshness).toBe("fresh");
  expect(Object.keys(partial).sort()).toEqual(["preparationId", "projectionVersion", "sources", "status", "today"]);
  expect(await rt.orchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });
  expect(await rt.examsOrchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });
  expect(await rt.reviewItemsOrchestrator.bootstrapLearner({ userId })).toMatchObject({ status: "attached", preparationId: PREP, streamState: "LIVE" });

  // ---- 4. ROUND 2 of real owner writes, delivered LIVE ---------------------------------------------------------------
  const today = await programDay(11);
  expect(today.date).toBe(TODAY);
  // the daily close carries day 10's pending tasks onto TODAY: each carried copy keeps its source's sort_order, so today
  // holds sort_order TIES between its own and its carried tasks — both reads must order them the same way (by id)
  expect(await plannerRepo.carryOverPendingTasks(userId, d10.date, progressProvider)).toBeGreaterThan(0);
  await plannerRepo.appendTask(userId, TODAY, { type: "soru_cozumu", title: "W10-P e2e — ek soru çözümü", subjectKey: "matematik", topicKey: "problemler", targetQuestions: 40, date: TODAY });
  await plannerRepo.setTaskStatus(userId, today.tasks[0].id, { status: "tamamlandi" });
  await session(TODAY, 25, 4, 2, 35);
  await progressRepos.studySessions.updateStudySession(userId, { id: sYesterday.summary.id, subjectId: "matematik", topicId: "problemler", questionCount: 33, correct: 28, wrong: 4, blank: 1, durationMin: 50 });
  await progressRepos.studySessions.deleteStudySession(userId, sOld.summary.id);
  await progressRepos.sr.recordReview(userId, srOverdue.id, "hatirladim", TODAY); // reviewed → no longer due
  await examsRepo.createExam(userId, examRequest("2026-07-24", "F", "genel_deneme", [{ subjectId: "turkce", correct: 28, wrong: 0, blank: 2 }, { subjectId: "matematik", correct: 20, wrong: 8, blank: 2 }]));
  expect(await examsRepo.deleteExam(userId, examC.id)).toBe(true);

  expect(await relayAll(h)).toBeGreaterThan(0);
  const live = await consumeAll(h);
  expect(Object.keys(live).every((o) => o === "APPLIED" || o === "BUFFERED_GAP"), JSON.stringify(live)).toBe(true);
  expect(live.APPLIED ?? 0).toBeGreaterThan(0);

  // ---- 5. the read model over HTTP: ready, every source fresh at the owner's own sequence ----------------------------
  const ctx = await readContext(h);
  expect(ctx).toMatchObject({ status: "ready", preparationId: PREP, projectionVersion: 1, today: TODAY });
  const sequences = await ownerSequences(h);
  expect(ctx.sources).toEqual(AI_LEARNER_CONTEXT_SOURCE_NAMES.map((source) => ({ source, watermark: sequences[source], freshness: "fresh" })));

  // ---- 6. the legacy owner reads with the SAME today ----------------------------------------------------------------
  const progress = await progressRepos.system.getAiContext(userId, TODAY);
  const planner = await plannerRepo.getToday(userId, TODAY);
  const exams = await examsRepo.getAiContext(userId, 5);

  // Non-vacuity: the fixture exercises every field's non-trivial branch.
  expect(progress.todayQuestions).toBe(12 + 25);
  expect(progress.studySummary.totalQuestions).toBeGreaterThan(progress.todayQuestions);
  expect(progress.studySummary.totalQuestions).toBe(40 + 33 + 12 + 9 + 25); // the March session counted: all-time
  expect(progress.dueReviewsCount).toBe(2);
  expect(planner.programDay?.dayNumber).toBe(11);
  const tasks = planner.programDay?.tasks ?? [];
  expect(tasks.length).toBeGreaterThan(2);
  expect(tasks.some((t, i) => tasks.findIndex((u) => u.sortOrder === t.sortOrder) !== i), "sort_order ties on today").toBe(true);
  expect(exams.recentExams).toHaveLength(5);
  expect(exams.recentExams.filter((x) => x.date === "2026-07-18")).toHaveLength(2); // a same-date tie broken by creation

  // ---- 7. field by field --------------------------------------------------------------------------------------------
  expect(ctx.todayActivity).toEqual({ questions: progress.todayQuestions, studyMinutes: progress.todayStudyMinutes });
  expect(ctx.studySummary).toEqual({
    periodDays: 14,
    totalQuestions: progress.studySummary.totalQuestions,
    correct: progress.studySummary.correctCount,
    wrong: progress.studySummary.wrongCount,
    blank: progress.studySummary.blankCount,
    studyMinutes: progress.studySummary.totalStudyMinutes,
  });
  expect(ctx.dueReviewsCount).toBe(progress.dueReviewsCount);
  expect(ctx.todayProgram).toEqual({
    dayNumber: planner.programDay?.dayNumber ?? null,
    isRestDay: Boolean(planner.programDay?.isRestDay),
    tasks: tasks.map((t) => ({ title: t.title, subjectKey: t.subjectKey ?? null, status: t.status })),
  });
  expect(ctx.recentExams?.map((x) => ({ date: x.examDate, totalNet: x.totalNet }))).toEqual(exams.recentExams.map((x) => ({ date: x.date, totalNet: x.totalNet })));
  // the type (L4 carries no exam name, D-W10-15) is the one each exam was created with
  const typeByName: Record<string, string> = { B: "gy_brans", D1: "gk_brans", D2: "genel_deneme", E: "konu_denemesi", F: "genel_deneme" };
  expect(ctx.recentExams?.map((x) => x.examType)).toEqual(exams.recentExams.map((x) => typeByName[x.name]));
}

/** The snapshot claim (live only): a write committed by ANOTHER connection during a read is invisible to that read. */
async function proveSnapshot(h: Harness): Promise<void> {
  const before = await readAiLearnerContext(h.e.l4, h.userId, { now: FIXED_NOW });
  if (before.status !== "ok" || before.response.status !== "ready") throw new Error("expected a ready learner");
  const studyBefore = before.response.sources.find((s) => s.source === "progress.study_sessions")!;

  let injected = false;
  const concurrentWrite = async (): Promise<void> => {
    // committed on the POOL (another connection) while the read's transaction is open
    await h.e.l4`
      INSERT INTO learner_home_study_sessions (projection_version, user_id, session_id, topic_id, subject_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at)
      VALUES (1, ${h.userId}::uuid, ${randomUUID()}::uuid, 'problemler', 'matematik', 3, 0, 0, 600, ${`${TODAY}T00:00:00.000Z`}::timestamptz)
    `;
    await h.e.l4`
      UPDATE projection_checkpoints SET last_applied_sequence = last_applied_sequence + 1, highest_seen_sequence = highest_seen_sequence + 1
      WHERE projection_name = 'learner_home' AND projection_version = 1 AND source_name = 'progress.study_sessions' AND user_id = ${h.userId}::uuid
    `;
    injected = true;
  };
  // wrap the pool: inside the read's transaction, right after the checkpoint read, the other connection commits
  const pool = h.e.l4;
  const wrapped = Object.assign((strings: TemplateStringsArray, ...values: unknown[]) => (pool as unknown as (s: TemplateStringsArray, ...v: unknown[]) => unknown)(strings, ...values), {
    json: pool.json,
    unsafe: pool.unsafe,
    begin: (mode: string, callback: (tx: postgres.Sql) => Promise<unknown>) =>
      (pool.begin as unknown as (m: string, cb: (tx: postgres.Sql) => Promise<unknown>) => Promise<unknown>)(mode, (tx) => {
        const hooked = Object.assign(
          async (strings: TemplateStringsArray, ...values: unknown[]) => {
            const rows = await (tx as unknown as (s: TemplateStringsArray, ...v: unknown[]) => Promise<unknown>)(strings, ...values);
            if (!injected && strings.join("").includes("FROM projection_checkpoints")) await concurrentWrite();
            return rows;
          },
          { json: tx.json, unsafe: tx.unsafe },
        );
        return callback(hooked as unknown as postgres.Sql);
      }),
  }) as unknown as postgres.Sql;

  const during = await readAiLearnerContext(wrapped, h.userId, { now: FIXED_NOW });
  expect(injected).toBe(true);
  // the read is ONE snapshot: neither the new row nor the new watermark is seen
  expect(during).toEqual(before);
  // a later read sees both (the write really committed)
  const after = await readAiLearnerContext(h.e.l4, h.userId, { now: FIXED_NOW });
  if (after.status !== "ok" || after.response.status !== "ready") throw new Error("expected a ready learner");
  expect(after.response.todayActivity).toEqual({
    questions: (before.response.todayActivity?.questions ?? 0) + 3,
    studyMinutes: (before.response.todayActivity?.studyMinutes ?? 0) + 10,
  });
  expect(after.response.sources.find((s) => s.source === "progress.study_sessions")?.watermark).toBe(studyBefore.watermark + 1);
}

// ---------------------------------------------------------------------------------------------------------------------
// The describes
// ---------------------------------------------------------------------------------------------------------------------

describe("W10-P — AI learner-context read model ≡ legacy owner reads (default lane: the owners' test helpers)", () => {
  let e: Engines;
  let h: Harness;
  beforeAll(async () => {
    e = await helperEngines();
    h = await startHarness(e);
  }, 180_000);
  afterAll(async () => {
    await h?.close();
    await e?.close();
  });

  it("every v1 field served over HTTP equals the legacy owner value for the same learner and today; watermarks = owner sequences", async () => {
    await proveEquivalence(h);
  }, 180_000);

  it("the route path is the contract constant (the consumer and the server agree)", () => {
    expect(AI_LEARNER_CONTEXT_ROUTE_PATH).toBe("/v1/internal/ai-learner-context");
  });
});

describe.skipIf(!LIVE_REQUIRED)("W10-P — AI learner-context read model ≡ legacy owner reads (live PostgreSQL 17 lane)", () => {
  let e: Engines;
  let h: Harness;
  beforeAll(async () => {
    if (!LIVE_URL) throw new Error("W10_LIVE_PG_REQUIRED=1 but W10_LIVE_PG_URL is not set");
    e = await liveEngines(LIVE_URL);
    expect(e.live).toBe(true);
    h = await startHarness(e);
  }, 180_000);
  afterAll(async () => {
    await h?.close();
    await e?.close();
  });

  it("every v1 field served over HTTP equals the legacy owner value for the same learner and today; watermarks = owner sequences", async () => {
    await proveEquivalence(h);
  }, 180_000);

  it("the read is ONE REPEATABLE READ snapshot: a write committed by another connection during the read is invisible to it", async () => {
    await proveSnapshot(h);
  }, 60_000);
});
