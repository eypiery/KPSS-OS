/**
 * W10-K item 1 (WAVE10_EXECUTION_BRIEF §4 "W10-K" item 1, D-W10-2, D-W10-3, D-W10-15) —
 * local proof profile `AI_CONTEXT_SOURCE=projection` (default stays `owner` until `W10-EXT-CUTOVER`).
 *
 * Proves, over real in-process services + recording HTTP proxies:
 *  1. The default `AI_CONTEXT_SOURCE` remains `"owner"` until `W10-EXT-CUTOVER`.
 *  2. With `AI_CONTEXT_SOURCE=projection`, `ai-api`'s outbound set is:
 *     - deep ask: `{ read-api AI learner context, progress ai-context, settings user }` — 0 exams calls, 0 planner calls;
 *     - fast ask: `{ read-api AI learner context, progress ai-context }` — 0 exams calls, 0 planner calls, 0 settings calls.
 *  3. On the same seeded learner (real owner writes → outbox → relays → backbone → read-api runtime → L4 → read-api HTTP):
 *     - `fast` prompt in `projection` mode is byte-for-byte identical to `owner` mode;
 *     - `deep` prompt in `projection` mode equals `owner` mode everywhere EXCEPT the recorded D-W10-15 exam line
 *       (`examName` rendered from `examType`, `durationMinutes: null`), and becomes byte-for-byte identical once
 *       only `recentExams` is mapped through the D-W10-15 projection transform.
 *
 * Synthetic learners and credentials only; no exact relay/backbone row count is asserted.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AI_COACH_ASK_ROUTE_PATH, AI_LEARNER_CONTEXT_ROUTE_PATH, type CreateExamRequest } from "@kpss/contracts";
import { createServiceAuthHeaders, TestTokenVerifier, type HttpServer } from "@kpss/service-core";
// --- Progress ---
import { createTestProgressDatabase, type TestPostgresInstance as ProgressTestDb } from "../../services/progress-api/src/__tests__/test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "../../services/progress-api/src/__tests__/test-backbone-helper.js";
import { createPostgresProgressRepositories } from "../../services/progress-api/src/adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../../services/progress-api/src/domain/types.js";
import { createProgressApp, type ProgressAppInstance } from "../../services/progress-api/src/app.js";
import { relayDrainOnce as progressRelayDrainOnce } from "../../services/progress-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as ProgressBackbone } from "../../services/progress-api/src/events/postgres-event-backbone.js";
// --- Planner ---
import { createTestPlannerDatabase, type TestPostgresInstance as PlannerTestDb } from "../../services/planner-api/src/__tests__/test-pg-helper.js";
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
// --- Exams ---
import { createTestExamsDatabase, type TestPostgresInstance as ExamsTestDb } from "../../services/exams-api/src/__tests__/test-pg-helper.js";
import { PostgresExamsRepository } from "../../services/exams-api/src/adapters/postgres-exams-repository.js";
import { createExamsApp, type ExamsAppInstance } from "../../services/exams-api/src/app.js";
import { relayDrainOnce as examsRelayDrainOnce } from "../../services/exams-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as ExamsBackbone } from "../../services/exams-api/src/events/postgres-event-backbone.js";
// --- Settings ---
import { createSettingsApp, type SettingsAppInstance } from "../../services/settings-api/src/app.js";
import { InMemorySettingsRepository } from "../../services/settings-api/src/adapters/in-memory-settings-repository.js";
// --- Read API ---
import { createTestL4Database, type TestDb as L4TestDb } from "../../services/read-api/src/__tests__/test-db.js";
import { json, startTestOwner, type TestOwner } from "../../services/read-api/src/__tests__/source-test-server.js";
import { composeReadApiRuntime, type ReadApiRuntime } from "../../services/read-api/src/runtime/composition.js";
import { createReadApiServer } from "../../services/read-api/src/server/read-api-server.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../services/read-api/src/sources/preparation-baseline-client.js";
// --- AI API ---
import { InMemoryAiPersistenceRepository } from "../../services/ai-api/src/adapters/in-memory-ai-persistence-repository.js";
import { createAiApp, type AiAppInstance } from "../../services/ai-api/src/app.js";
import { loadOrchestrationConfig, validateAiOrchestrationConfig, type AiOrchestrationConfig } from "../../services/ai-api/src/config.js";
import { buildCoachSystemPrompt } from "../../services/ai-api/src/orchestration/prompts.js";
import type { AiCoachContext } from "../../services/ai-api/src/orchestration/types.js";
import {
  createRecordingCoachProviders,
  startRecordingProxy,
  type RecordingProxy,
} from "./__tests__/w10-ai-boundary-e2e/harness";

const FIXED_NOW = new Date("2026-07-25T09:00:00.000Z");
const TODAY = "2026-07-25";
const PROGRAM_START = "2026-07-15";
const PREP_ID = "00000000-0000-4000-8000-0000000a1f10";

const CORE_TO_AI_SECRET = "synthetic-w10k-core-to-ai-secret";
const CORE_TO_READ_API_SECRET = "synthetic-w10k-core-to-read-api-secret";
const AI_SECRETS = {
  readApi: "synthetic-w10k-ai-to-read-api-secret",
  progress: "synthetic-w10k-ai-to-progress-secret",
  settings: "synthetic-w10k-ai-to-settings-secret",
  exams: "synthetic-w10k-ai-to-exams-secret",
  planner: "synthetic-w10k-ai-to-planner-secret",
} as const;
const READ_API_SECRETS = {
  progress: "synthetic-w10k-read-api-to-progress-secret",
  planner: "synthetic-w10k-read-api-to-planner-secret",
  exams: "synthetic-w10k-read-api-to-exams-secret",
  analytics: "synthetic-w10k-read-api-to-analytics-secret",
} as const;
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const baseOf = (port: number): string => `http://127.0.0.1:${port}`;

type RelayResult = { claimed: number; published: number; failed: number; rejectedBySourceAuthority: number };

async function drain(name: string, once: () => Promise<RelayResult>): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    const r = await once();
    expect(r.failed, `${name} relay failed`).toBe(0);
    expect(r.rejectedBySourceAuthority, `${name} relay rejected`).toBe(0);
    if (r.claimed === 0) return;
  }
  throw new Error(`${name} relay did not drain`);
}

async function consumeAll(rt: ReadApiRuntime): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    await rt.consume();
    if (Number((await rt.projectionStats()).backbonePending) === 0) return;
  }
  throw new Error("read-api consumer did not drain");
}

function examRequest(
  date: string,
  name: string,
  type: CreateExamRequest["type"],
  subjectResults: CreateExamRequest["subjectResults"],
): CreateExamRequest {
  return {
    date,
    name,
    publisher: "W10-K Yayınevi",
    type,
    durationMin: 135,
    totalQuestions: 120,
    note: null,
    subjectResults,
    topicResults: [],
  };
}

function extractStudentDataJson(systemPrompt: string): string {
  const match = /<STUDENT_DATA>\n([\s\S]*?)\n<\/STUDENT_DATA>/.exec(systemPrompt);
  if (!match) throw new Error("missing <STUDENT_DATA> block in systemPrompt");
  return match[1]!;
}

describe("W10-K item 1 — projection-first profile", () => {
  const userId = randomUUID();
  let progressDb: ProgressTestDb;
  let plannerDb: PlannerTestDb;
  let examsDb: ExamsTestDb;
  let backboneDb: TestBackboneInstance;
  let l4Db: L4TestDb;

  let progressApp: ProgressAppInstance;
  let plannerApp: PlannerAppInstance;
  let examsApp: ExamsAppInstance;
  let settingsApp: SettingsAppInstance;
  let readServer: HttpServer;
  let platform: TestOwner;
  let rt: ReadApiRuntime;

  let proxies: {
    readApi: RecordingProxy;
    progress: RecordingProxy;
    settings: RecordingProxy;
    exams: RecordingProxy;
    planner: RecordingProxy;
  };

  let projectionAiApp: AiAppInstance;
  let ownerAiApp: AiAppInstance;
  let projectionAiBase: string;
  let ownerAiBase: string;
  const projectionPrompts = createRecordingCoachProviders();
  const ownerPrompts = createRecordingCoachProviders();

  beforeAll(async () => {
    [progressDb, plannerDb, examsDb, backboneDb, l4Db] = await Promise.all([
      createTestProgressDatabase(),
      createTestPlannerDatabase(),
      createTestExamsDatabase(),
      createTestEventBackbone(),
      createTestL4Database(),
    ]);

    await progressDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
    await plannerDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
    await examsDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;

    const progressRepos: ProgressRepositories = createPostgresProgressRepositories(progressDb.sql);
    const plannerRepo = new PostgresPlannerRepository(plannerDb.sql);
    const examsRepo = new PostgresExamsRepository(examsDb.sql);
    const settingsRepo = new InMemorySettingsRepository();
    const curriculum = new CanonicalPlannerCurriculumProvider();
    const verifier = new TestTokenVerifier();

    progressApp = createProgressApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-progress-w10k",
        serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_SECRETS.progress, "ai-api": AI_SECRETS.progress }),
      },
      verifier,
      repositories: progressRepos,
    });
    plannerApp = createPlannerApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-planner-w10k",
        serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_SECRETS.planner, "ai-api": AI_SECRETS.planner }),
      },
      verifier,
      repository: plannerRepo,
      clock: new MockPlannerClock(TODAY),
      progressProvider: new InMemoryPlannerProgressProvider(),
      settingsProvider: new InMemoryPlannerSettingsProvider(),
      curriculumProvider: curriculum,
    });
    examsApp = createExamsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-exams-w10k",
        serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_SECRETS.exams, "ai-api": AI_SECRETS.exams }),
      },
      verifier,
      repository: examsRepo,
    });
    settingsApp = createSettingsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-settings-w10k",
        serviceAuthCallersJson: JSON.stringify({ "ai-api": AI_SECRETS.settings }),
      },
      verifier,
      repository: settingsRepo,
    });

    platform = await startTestOwner((req, res) => {
      const url = new URL(req.url ?? "/", "http://owner.invalid");
      const id = (url.searchParams.get("userId") ?? "").toLowerCase();
      if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId: id, eligible: true });
      if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) {
        return json(res, 200, { userId: id, preparationId: PREP_ID, origin: "migration_baseline" });
      }
      return json(res, 500, {});
    });

    readServer = createReadApiServer({
      sql: l4Db.sql,
      serviceAuthCallersJson: JSON.stringify({ core: CORE_TO_READ_API_SECRET, "ai-api": AI_SECRETS.readApi }),
      aiLearnerContextEnabled: true,
      now: () => FIXED_NOW,
    });

    const [progressAddr, plannerAddr, examsAddr, settingsAddr, readAddr] = await Promise.all([
      progressApp.server.listen(0, "127.0.0.1"),
      plannerApp.server.listen(0, "127.0.0.1"),
      examsApp.server.listen(0, "127.0.0.1"),
      settingsApp.server.listen(0, "127.0.0.1"),
      readServer.listen(0, "127.0.0.1"),
    ]);

    rt = composeReadApiRuntime({
      l4: l4Db.sql,
      backbone: backboneDb.sql,
      platform: { baseUrl: platform.baseUrl, credential: "synthetic-w10k-platform", ...SOURCE_CONFIG },
      progress: { baseUrl: baseOf(progressAddr.port), credential: READ_API_SECRETS.progress, ...SOURCE_CONFIG },
      planner: { baseUrl: baseOf(plannerAddr.port), credential: READ_API_SECRETS.planner, ...SOURCE_CONFIG },
      exams: { baseUrl: baseOf(examsAddr.port), credential: READ_API_SECRETS.exams, ...SOURCE_CONFIG },
      analytics: { baseUrl: platform.baseUrl, credential: READ_API_SECRETS.analytics, ...SOURCE_CONFIG },
      batchSize: 200,
    });

    // Seed identical learner state across all owners, then relay & bootstrap into read-api.
    await settingsRepo.createDefaultSettings(userId, {});
    await plannerRepo.ensureProvisioned(userId, PROGRAM_START, curriculum);
    await progressRepos.studySessions.createStudySession(userId, {
      subjectId: "matematik",
      topicId: "problemler",
      questionCount: 20,
      correct: 16,
      wrong: 3,
      blank: 1,
      durationMin: 30,
      date: TODAY,
    });
    await progressRepos.studySessions.createStudySession(userId, {
      subjectId: "turkce",
      topicId: "paragraf",
      questionCount: 15,
      correct: 12,
      wrong: 2,
      blank: 1,
      durationMin: 25,
      date: "2026-07-18",
    });
    await progressRepos.sr.createSrItem(userId, { refType: "konu", topicId: "problemler", nextReviewDate: TODAY });
    await progressRepos.wrongAnswers.createWrongAnswer(userId, {
      subjectId: "matematik",
      topicId: "problemler",
      mistakeReason: "islem_hatasi",
      correctReasoning: "W10-K sentetik yanlış kaydı.",
      difficulty: "orta",
      tags: [],
      source: null,
      photoPath: null,
    });
    await examsRepo.createExam(
      userId,
      examRequest("2026-07-20", "W10-K Türkiye Geneli 1", "genel_deneme", [
        { subjectId: "turkce", correct: 24, wrong: 4, blank: 2 },
        { subjectId: "matematik", correct: 22, wrong: 4, blank: 4 },
      ]),
    );
    await examsRepo.createExam(
      userId,
      examRequest("2026-07-12", "W10-K GY Branş", "gy_brans", [{ subjectId: "matematik", correct: 20, wrong: 8, blank: 2 }]),
    );

    await drain("progress", () => progressRelayDrainOnce(progressDb.sql, new ProgressBackbone(backboneDb.sql), { batchSize: 200 }));
    await drain("planner", () => plannerRelayDrainOnce(plannerDb.sql, new PlannerBackbone(backboneDb.sql), { batchSize: 200 }));
    await drain("exams", () => examsRelayDrainOnce(examsDb.sql, new ExamsBackbone(backboneDb.sql), { batchSize: 200 }));
    await consumeAll(rt);
    await rt.orchestrator.bootstrapLearner({ userId });
    await rt.plannerOrchestrator.bootstrapLearner({ userId });
    await rt.examsOrchestrator.bootstrapLearner({ userId });
    await rt.reviewItemsOrchestrator.bootstrapLearner({ userId });
    await consumeAll(rt);

    proxies = {
      readApi: await startRecordingProxy("readApi", baseOf(readAddr.port)),
      progress: await startRecordingProxy("progress", baseOf(progressAddr.port)),
      settings: await startRecordingProxy("settings", baseOf(settingsAddr.port)),
      exams: await startRecordingProxy("exams", baseOf(examsAddr.port)),
      planner: await startRecordingProxy("planner", baseOf(plannerAddr.port)),
    };

    const sharedOrchestrationEnv = {
      AI_COACH_ORCHESTRATION_ENABLED: "true",
      AI_API_READ_API_BASE_URL: proxies.readApi.baseUrl,
      AI_API_READ_API_SERVICE_SECRET: AI_SECRETS.readApi,
      AI_API_PROGRESS_BASE_URL: proxies.progress.baseUrl,
      AI_API_PROGRESS_SERVICE_SECRET: AI_SECRETS.progress,
      AI_API_SETTINGS_BASE_URL: proxies.settings.baseUrl,
      AI_API_SETTINGS_SERVICE_SECRET: AI_SECRETS.settings,
      AI_API_EXAMS_BASE_URL: proxies.exams.baseUrl,
      AI_API_EXAMS_SERVICE_SECRET: AI_SECRETS.exams,
      AI_API_PLANNER_BASE_URL: proxies.planner.baseUrl,
      AI_API_PLANNER_SERVICE_SECRET: AI_SECRETS.planner,
    };

    const projectionOrch: AiOrchestrationConfig = validateAiOrchestrationConfig(
      loadOrchestrationConfig({ ...sharedOrchestrationEnv, AI_CONTEXT_SOURCE: "projection" }),
    );
    const ownerOrch: AiOrchestrationConfig = validateAiOrchestrationConfig(
      loadOrchestrationConfig({ ...sharedOrchestrationEnv, AI_CONTEXT_SOURCE: "owner" }),
    );

    const callersJson = JSON.stringify({ core: CORE_TO_AI_SECRET });
    projectionAiApp = createAiApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-ai-w10k-projection",
        fakeAiEnabled: true,
        serviceAuthCallersJson: callersJson,
        orchestration: projectionOrch,
      },
      repo: new InMemoryAiPersistenceRepository(),
      coachProviders: projectionPrompts.providers,
      clock: () => FIXED_NOW,
    });
    ownerAiApp = createAiApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-ai-w10k-owner",
        fakeAiEnabled: true,
        serviceAuthCallersJson: callersJson,
        orchestration: ownerOrch,
      },
      repo: new InMemoryAiPersistenceRepository(),
      coachProviders: ownerPrompts.providers,
      clock: () => FIXED_NOW,
    });

    const [projAddr, ownAddr] = await Promise.all([
      projectionAiApp.server.listen(0, "127.0.0.1"),
      ownerAiApp.server.listen(0, "127.0.0.1"),
    ]);
    projectionAiBase = baseOf(projAddr.port);
    ownerAiBase = baseOf(ownAddr.port);
  }, 120_000);

  afterAll(async () => {
    await Promise.allSettled([
      projectionAiApp?.close(),
      ownerAiApp?.close(),
      proxies?.readApi.close(),
      proxies?.progress.close(),
      proxies?.settings.close(),
      proxies?.exams.close(),
      proxies?.planner.close(),
      readServer?.close(),
      platform?.close(),
      progressApp?.close(),
      plannerApp?.close(),
      examsApp?.close(),
      settingsApp?.close(),
      progressDb?.close(),
      plannerDb?.close(),
      examsDb?.close(),
      backboneDb?.close(),
      l4Db?.close(),
    ]);
  }, 30_000);

  function resetProxies(): void {
    for (const p of Object.values(proxies)) p.reset();
  }

  async function askCoach(baseUrl: string, message: string): Promise<void> {
    const res = await fetch(`${baseUrl}${AI_COACH_ASK_ROUTE_PATH}`, {
      method: "POST",
      headers: {
        ...createServiceAuthHeaders({ callerId: "core", credential: CORE_TO_AI_SECRET }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId, message }),
    });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('"type":"done"');
  }

  it("default AI_CONTEXT_SOURCE stays `owner` until W10-EXT-CUTOVER, and `projection` requires only {readApi, progress, settings}", () => {
    const def = loadOrchestrationConfig({});
    expect(def.contextSource).toBe("owner");

    const proj = validateAiOrchestrationConfig(
      loadOrchestrationConfig({
        AI_COACH_ORCHESTRATION_ENABLED: "true",
        AI_CONTEXT_SOURCE: "projection",
        AI_API_READ_API_BASE_URL: "http://127.0.0.1:3010",
        AI_API_READ_API_SERVICE_SECRET: "r",
        AI_API_PROGRESS_BASE_URL: "http://127.0.0.1:3005",
        AI_API_PROGRESS_SERVICE_SECRET: "p",
        AI_API_SETTINGS_BASE_URL: "http://127.0.0.1:3008",
        AI_API_SETTINGS_SERVICE_SECRET: "s",
      }),
    );
    expect(proj.contextSource).toBe("projection");
  });

  it("outbound set in projection mode = {read-api AI context, progress ai-context, settings user} (deep) and {read-api AI context, progress ai-context} (fast); 0 exams and 0 planner calls", async () => {
    resetProxies();
    await askCoach(projectionAiBase, "Son denemelerimi analiz et.");
    expect({
      readApi: proxies.readApi.requests.length,
      progress: proxies.progress.requests.length,
      settings: proxies.settings.requests.length,
      exams: proxies.exams.requests.length,
      planner: proxies.planner.requests.length,
    }).toEqual({ readApi: 1, progress: 1, settings: 1, exams: 0, planner: 0 });
    expect(proxies.readApi.requests[0]).toMatchObject({ method: "GET", path: AI_LEARNER_CONTEXT_ROUTE_PATH, query: { userId }, statusCode: 200 });
    expect(proxies.progress.requests[0]).toMatchObject({
      method: "GET",
      path: "/v1/internal/progress/ai-context",
      query: { userId, today: TODAY },
      statusCode: 200,
    });
    expect(proxies.settings.requests[0]).toMatchObject({ method: "GET", path: "/v1/internal/settings/user", query: { userId }, statusCode: 200 });

    resetProxies();
    await askCoach(projectionAiBase, "Bugün kaç soru çözdüm?");
    expect({
      readApi: proxies.readApi.requests.length,
      progress: proxies.progress.requests.length,
      settings: proxies.settings.requests.length,
      exams: proxies.exams.requests.length,
      planner: proxies.planner.requests.length,
    }).toEqual({ readApi: 1, progress: 1, settings: 0, exams: 0, planner: 0 });
  });

  it("fast prompt in projection mode is byte-for-byte identical to owner mode", async () => {
    projectionPrompts.reset();
    ownerPrompts.reset();

    await askCoach(projectionAiBase, "Bugün kaç soru çözdüm?");
    await askCoach(ownerAiBase, "Bugün kaç soru çözdüm?");

    expect(projectionPrompts.promptCalls).toHaveLength(1);
    expect(ownerPrompts.promptCalls).toHaveLength(1);
    expect(projectionPrompts.promptCalls[0]!.role).toBe("fastCoach");
    expect(projectionPrompts.promptCalls[0]!.systemPrompt).toBe(ownerPrompts.promptCalls[0]!.systemPrompt);
  });

  it("deep prompt in projection mode equals owner mode everywhere except the D-W10-15 exam line", async () => {
    projectionPrompts.reset();
    ownerPrompts.reset();

    await askCoach(projectionAiBase, "Son denemelerimi analiz et.");
    await askCoach(ownerAiBase, "Son denemelerimi analiz et.");

    expect(projectionPrompts.promptCalls).toHaveLength(1);
    expect(ownerPrompts.promptCalls).toHaveLength(1);
    const projPrompt = projectionPrompts.promptCalls[0]!.systemPrompt;
    const ownPrompt = ownerPrompts.promptCalls[0]!.systemPrompt;

    const projCtx = JSON.parse(extractStudentDataJson(projPrompt)) as AiCoachContext;
    const ownCtx = JSON.parse(extractStudentDataJson(ownPrompt)) as AiCoachContext;

    // Every non-exam field is identical.
    expect({ ...projCtx, recentExams: [] }).toEqual({ ...ownCtx, recentExams: [] });

    // D-W10-15 exam delta: owner carries exam name + durationMinutes; projection carries examType + null durationMinutes.
    expect(ownCtx.recentExams).toEqual([
      { examName: "W10-K Türkiye Geneli 1", date: "2026-07-20", totalNet: 44, durationMinutes: 135 },
      { examName: "W10-K GY Branş", date: "2026-07-12", totalNet: 18, durationMinutes: 135 },
    ]);
    expect(projCtx.recentExams).toEqual([
      { examName: "genel_deneme", date: "2026-07-20", totalNet: 44, durationMinutes: null },
      { examName: "gy_brans", date: "2026-07-12", totalNet: 18, durationMinutes: null },
    ]);

    // Applying only the D-W10-15 exam projection to owner's context yields a byte-for-byte identical prompt.
    const examTypeByName: Record<string, string> = {
      "W10-K Türkiye Geneli 1": "genel_deneme",
      "W10-K GY Branş": "gy_brans",
    };
    const ownerWithD15ExamLine: AiCoachContext = {
      ...ownCtx,
      recentExams: ownCtx.recentExams.map((e) => ({
        examName: examTypeByName[e.examName] ?? e.examName,
        date: e.date,
        totalNet: e.totalNet,
        durationMinutes: null,
      })),
    };
    expect(projPrompt).toBe(buildCoachSystemPrompt(ownerWithD15ExamLine));
  });
});
