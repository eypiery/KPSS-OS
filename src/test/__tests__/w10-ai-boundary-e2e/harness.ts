/**
 * W10-X test harness (WAVE10_EXECUTION_BRIEF §4 "W10-X") — lives under `src/test/__tests__/w10-ai-boundary-e2e/`
 * so runtime boundary scanners (`scripts/check-core-runtime-boundaries.ts`, `w10-ai-import-fence.test.ts`) skip it.
 *
 * Composes:
 *  - real in-process owner apps (`progress-api`, `planner-api`, `exams-api`, `settings-api`, `content-api` baked gen);
 *  - W4 seeding harness (owner writes → domain outbox → relays → event backbone → read-api runtime → L4 store);
 *  - real `read-api` HTTP server with `aiLearnerContextEnabled: true`;
 *  - W10-T's deduplicating `FakeOwnerCommand` HTTP server;
 *  - a recording HTTP reverse proxy in front of EVERY `ai-api` upstream (`readApi`, `progress`, `settings`, `exams`,
 *    `planner`, `content`, `fakeOwner`);
 *  - an isolated PGlite AI database wrapped with a SQL query recorder (`aiDb`), plus SQL recorders on the W4 databases;
 *  - in-process `ai-api` (`createAiApp`) in `projection` mode, `AI_RETRIEVAL_ENABLED=true`, `AI_TOOLS_ENABLED=true`, with
 *    recording fake coach providers so tests inspect the exact `systemPrompt` sent to the model.
 */

import { randomUUID } from "node:crypto";
import { createServer, request as httpRequest, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type postgres from "postgres";
import { z } from "../../../../services/ai-api/node_modules/zod/index.js";
import {
  AI_LEARNER_CONTEXT_SOURCE_NAMES,
  isGetAiLearnerContextResponse,
  type CreateExamRequest,
} from "@kpss/contracts";
import { TestTokenVerifier, type HttpServer } from "@kpss/service-core";
// --- Progress ---
import { createTestProgressDatabase } from "../../../../services/progress-api/src/__tests__/test-pg-helper.js";
import { createTestEventBackbone } from "../../../../services/progress-api/src/__tests__/test-backbone-helper.js";
import { createPostgresProgressRepositories } from "../../../../services/progress-api/src/adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../../../../services/progress-api/src/domain/types.js";
import { createProgressApp, type ProgressAppInstance } from "../../../../services/progress-api/src/app.js";
import { relayDrainOnce as progressRelayDrainOnce } from "../../../../services/progress-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as ProgressBackbone } from "../../../../services/progress-api/src/events/postgres-event-backbone.js";
// --- Planner ---
import { createTestPlannerDatabase } from "../../../../services/planner-api/src/__tests__/test-pg-helper.js";
import { PostgresPlannerRepository } from "../../../../services/planner-api/src/adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../../../services/planner-api/src/adapters/providers.js";
import { createPlannerApp, type PlannerAppInstance } from "../../../../services/planner-api/src/app.js";
import { MockPlannerClock } from "../../../../services/planner-api/src/domain/clock.js";
import { relayDrainOnce as plannerRelayDrainOnce } from "../../../../services/planner-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as PlannerBackbone } from "../../../../services/planner-api/src/events/postgres-event-backbone.js";
// --- Exams ---
import { createTestExamsDatabase } from "../../../../services/exams-api/src/__tests__/test-pg-helper.js";
import { PostgresExamsRepository } from "../../../../services/exams-api/src/adapters/postgres-exams-repository.js";
import { createExamsApp, type ExamsAppInstance } from "../../../../services/exams-api/src/app.js";
import { relayDrainOnce as examsRelayDrainOnce } from "../../../../services/exams-api/src/events/outbox-relay.js";
import { PostgresEventBackbone as ExamsBackbone } from "../../../../services/exams-api/src/events/postgres-event-backbone.js";
// --- Settings ---
import { createSettingsApp, type SettingsAppInstance } from "../../../../services/settings-api/src/app.js";
import { InMemorySettingsRepository } from "../../../../services/settings-api/src/adapters/in-memory-settings-repository.js";
// --- Content ---
import { createContentApp, type ContentAppInstance } from "../../../../services/content-api/src/app.js";
// --- Read API ---
import { createTestL4Database } from "../../../../services/read-api/src/__tests__/test-db.js";
import { json, startTestOwner, type TestOwner } from "../../../../services/read-api/src/__tests__/source-test-server.js";
import { composeReadApiRuntime, type ReadApiRuntime } from "../../../../services/read-api/src/runtime/composition.js";
import { createReadApiServer } from "../../../../services/read-api/src/server/read-api-server.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../../../services/read-api/src/sources/preparation-baseline-client.js";
// --- AI API ---
import { createTestAiDatabase } from "../../../../services/ai-api/src/__tests__/test-pg-helper.js";
import { startFakeOwnerCommand, type FakeOwnerCommand } from "../../../../services/ai-api/src/__tests__/support/fake-owner-command.js";
import { createAiApp, type AiAppInstance } from "../../../../services/ai-api/src/app.js";
import { loadOrchestrationConfig, validateAiOrchestrationConfig } from "../../../../services/ai-api/src/config.js";
import type { CoachProviderSet } from "../../../../services/ai-api/src/orchestration/coach-service.js";
import type { AiConversationMessage, AiProviderInput, AiProviderResponse } from "../../../../services/ai-api/src/orchestration/types.js";
import { FakeAiProvider, FakeMultimodalProvider } from "../../../../services/ai-api/src/providers/fake-ai-provider.js";
import { FakeClassifySafetyProvider } from "../../../../services/ai-api/src/providers/fake-capability-providers.js";
import { createOwnerHttpClient } from "../../../../services/ai-api/src/sources/owner-http.js";
import { createReadApiAiContextClient } from "../../../../services/ai-api/src/sources/read-api-ai-context-client.js";
import { createOwnerCommandPort, createToolGateway, createToolRegistry } from "../../../../services/ai-api/src/tools/index.js";

export const W10X_FIXED_NOW = new Date("2026-07-25T09:00:00.000Z");
export const W10X_TODAY = "2026-07-25";
export const W10X_PROGRAM_START = "2026-07-15";
export const W10X_PREP_ID = "00000000-0000-4000-8000-0000000a1e10";
export const W10X_CORE_TO_AI_SECRET = "synthetic-w10x-core-to-ai-secret";
export const W10X_MOVE_TASK_PATH = "/v1/internal/planner/ai-tools/move-task";

export const W10X_AI_CALLER_SECRETS = {
  readApi: "synthetic-w10x-ai-to-read-api-secret",
  progress: "synthetic-w10x-ai-to-progress-secret",
  settings: "synthetic-w10x-ai-to-settings-secret",
  exams: "synthetic-w10x-ai-to-exams-secret",
  planner: "synthetic-w10x-ai-to-planner-secret",
  fakeOwner: "synthetic-w10x-ai-to-fake-owner-secret",
} as const;

const READ_API_TO = {
  progress: "synthetic-w10x-read-api-to-progress-secret",
  planner: "synthetic-w10x-read-api-to-planner-secret",
  exams: "synthetic-w10x-read-api-to-exams-secret",
  analytics: "synthetic-w10x-read-api-to-analytics-secret",
} as const;

const CORE_TO_READ_API = "synthetic-w10x-core-to-read-api-secret";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const baseOf = (port: number): string => `http://127.0.0.1:${port}`;

// ---------------------------------------------------------------------------------------------------------------------
// Recording HTTP reverse proxy
// ---------------------------------------------------------------------------------------------------------------------

export interface RecordedHttpRequest {
  readonly upstream: string;
  readonly method: string;
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
  readonly headers: Readonly<Record<string, string | undefined>>;
  readonly bodyText: string;
  readonly bodyJson: unknown;
  statusCode: number | null;
  aborted: boolean;
}

export interface RecordingProxy {
  readonly name: string;
  readonly baseUrl: string;
  readonly requests: readonly RecordedHttpRequest[];
  reset(): void;
  close(): Promise<void>;
}

async function readIncomingBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function startRecordingProxy(name: string, targetBaseUrl: string): Promise<RecordingProxy> {
  const target = new URL(targetBaseUrl);
  const requests: RecordedHttpRequest[] = [];
  const activeUpstreamReqs = new Set<ReturnType<typeof httpRequest>>();

  const server: Server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://proxy.invalid");
      const bodyBuf = await readIncomingBody(req);
      const bodyText = bodyBuf.toString("utf8");
      let bodyJson: unknown = null;
      if (bodyText.trim().length > 0) {
        try {
          bodyJson = JSON.parse(bodyText);
        } catch {
          bodyJson = null;
        }
      }

      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        headers[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
      }

      const record: RecordedHttpRequest = {
        upstream: name,
        method: req.method ?? "GET",
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        headers,
        bodyText,
        bodyJson,
        statusCode: null,
        aborted: false,
      };
      requests.push(record);

      const forwardHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(headers)) {
        if (!v || k === "host" || k === "connection" || k === "content-length") continue;
        forwardHeaders[k] = v;
      }
      if (bodyBuf.byteLength > 0) {
        forwardHeaders["content-length"] = String(bodyBuf.byteLength);
      }
      forwardHeaders.connection = "close";

      const upstreamReq = httpRequest(
        {
          hostname: target.hostname,
          port: target.port,
          method: req.method,
          path: `${url.pathname}${url.search}`,
          headers: forwardHeaders,
        },
        (upstreamRes) => {
          record.statusCode = upstreamRes.statusCode ?? null;
          const resHeaders: Record<string, string | string[]> = {};
          for (const [hk, hv] of Object.entries(upstreamRes.headers)) {
            if (hv !== undefined && hk.toLowerCase() !== "transfer-encoding") {
              resHeaders[hk] = hv;
            }
          }
          if (!res.headersSent) {
            res.writeHead(upstreamRes.statusCode ?? 502, resHeaders);
          }
          upstreamRes.pipe(res);
        },
      );

      activeUpstreamReqs.add(upstreamReq);
      upstreamReq.on("close", () => {
        activeUpstreamReqs.delete(upstreamReq);
      });
      upstreamReq.on("error", () => {
        if (!res.headersSent && !res.writableEnded) {
          res.writeHead(502, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "proxy upstream error" }));
        } else if (!res.writableEnded) {
          res.destroy();
        }
      });

      res.on("close", () => {
        if (!res.writableEnded) {
          record.aborted = true;
          upstreamReq.destroy();
        }
      });

      if (bodyBuf.byteLength > 0) upstreamReq.write(bodyBuf);
      upstreamReq.end();
    })();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    name,
    baseUrl: baseOf(port),
    requests,
    reset() {
      requests.length = 0;
    },
    async close() {
      for (const u of activeUpstreamReqs) u.destroy();
      activeUpstreamReqs.clear();
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// SQL query recorder (wraps a postgres.Sql adapter without modifying production adapters)
// ---------------------------------------------------------------------------------------------------------------------

export interface SqlRecorder {
  readonly sql: postgres.Sql;
  readonly queries: () => readonly string[];
  reset(): void;
}

export function wrapSqlRecorder(inner: postgres.Sql): SqlRecorder {
  const recorded: string[] = [];

  const wrap = (target: postgres.Sql): postgres.Sql => {
    const fn = ((strings: TemplateStringsArray, ...values: unknown[]) => {
      recorded.push(strings.join("?").replace(/\s+/g, " ").trim());
      return (target as unknown as (s: TemplateStringsArray, ...v: unknown[]) => unknown)(strings, ...values);
    }) as unknown as postgres.Sql & Record<string, unknown>;

    if (typeof (target as unknown as Record<string, unknown>).json === "function") {
      fn.json = (val: unknown) => target.json(val as postgres.JSONValue);
    }
    if (typeof (target as unknown as Record<string, unknown>).unsafe === "function") {
      (fn as unknown as Record<string, unknown>).unsafe = (query: string, params?: unknown[]) => {
        recorded.push(query.replace(/\s+/g, " ").trim());
        return (target.unsafe as (q: string, p?: unknown[]) => unknown)(query, params);
      };
    }
    if (typeof (target as unknown as Record<string, unknown>).begin === "function") {
      fn.begin = (optionsOrCallback: unknown, maybeCallback?: unknown) => {
        if (typeof optionsOrCallback === "string") {
          const cb = maybeCallback as (tx: postgres.Sql) => Promise<unknown>;
          return (target.begin as unknown as (o: string, c: (tx: postgres.Sql) => Promise<unknown>) => Promise<unknown>)(
            optionsOrCallback,
            (tx) => cb(wrap(tx)),
          );
        }
        const cb = optionsOrCallback as (tx: postgres.Sql) => Promise<unknown>;
        return (target.begin as unknown as (c: (tx: postgres.Sql) => Promise<unknown>) => Promise<unknown>)((tx) => cb(wrap(tx)));
      };
    }
    if (typeof (target as unknown as Record<string, unknown>).reserve === "function") {
      fn.reserve = async () => {
        const reserved = await target.reserve();
        const wrappedReserved = wrap(reserved) as postgres.ReservedSql & Record<string, unknown>;
        wrappedReserved.release = () => reserved.release();
        return wrappedReserved;
      };
    }
    if (typeof (target as unknown as Record<string, unknown>).end === "function") {
      fn.end = (opts?: { timeout?: number }) => target.end(opts);
    }
    return fn as unknown as postgres.Sql;
  };

  return {
    sql: wrap(inner),
    queries: () => [...recorded],
    reset() {
      recorded.length = 0;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Recording fake coach providers
// ---------------------------------------------------------------------------------------------------------------------

export interface RecordedPromptCall {
  readonly role: string;
  readonly systemPrompt: string;
  readonly messages: readonly AiConversationMessage[];
}

export function createRecordingCoachProviders(): {
  readonly providers: CoachProviderSet;
  readonly promptCalls: RecordedPromptCall[];
  reset(): void;
} {
  const promptCalls: RecordedPromptCall[] = [];
  const safety = new FakeClassifySafetyProvider();
  const vision = new FakeMultimodalProvider();

  const makeTextProvider = (role: string) => {
    const inner = new FakeAiProvider({
      model: `fake-${role}`,
      responseContent: `KPSS Koçluk Analizi (${role}): Verilerinize ve yayımlanan içerik parçalarına göre çalışma önerisi hazırlandı.`,
      latencyMs: 0,
    });
    return {
      provider: inner.provider,
      model: inner.model,
      async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
        promptCalls.push({ role, systemPrompt: input.systemPrompt, messages: input.messages });
        return inner.generateText(input);
      },
      async generateTextStream(input: AiProviderInput, onToken: (delta: string) => void): Promise<AiProviderResponse> {
        promptCalls.push({ role, systemPrompt: input.systemPrompt, messages: input.messages });
        return inner.generateTextStream(input, onToken);
      },
    };
  };

  const roles = new Map<string, ReturnType<typeof makeTextProvider>>();
  const text = (role: string) => {
    let p = roles.get(role);
    if (!p) {
      p = makeTextProvider(role);
      roles.set(role, p);
    }
    return p;
  };

  return {
    providers: {
      text: (role) => text(role),
      vision: () => vision,
      safety: () => safety,
    },
    promptCalls,
    reset() {
      promptCalls.length = 0;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Full cross-service environment
// ---------------------------------------------------------------------------------------------------------------------

export interface OutageLearnerSeed {
  readonly userId: string;
  readonly token: string;
  readonly srItemId: string;
  readonly taskId: string;
}

export interface W10XEnvironment {
  readonly userId: string;
  readonly eLearner: OutageLearnerSeed;
  readonly aiApiBaseUrl: string;
  readonly aiApp: AiAppInstance;
  readonly contentApp: ContentAppInstance;
  readonly fakeOwner: FakeOwnerCommand;
  readonly ownerUrls: {
    readonly progress: string;
    readonly planner: string;
    readonly exams: string;
    readonly settings: string;
    readonly content: string;
    readonly readApi: string;
  };
  readonly proxies: {
    readonly readApi: RecordingProxy;
    readonly progress: RecordingProxy;
    readonly settings: RecordingProxy;
    readonly exams: RecordingProxy;
    readonly planner: RecordingProxy;
    readonly content: RecordingProxy;
    readonly fakeOwner: RecordingProxy;
  };
  readonly sqlRecorders: {
    readonly ai: SqlRecorder;
    readonly progress: SqlRecorder;
    readonly planner: SqlRecorder;
    readonly exams: SqlRecorder;
    readonly backbone: SqlRecorder;
    readonly l4: SqlRecorder;
  };
  readonly promptRecorder: ReturnType<typeof createRecordingCoachProviders>;
  resetAllRecorders(): void;
  allProxyRequests(): RecordedHttpRequest[];
  killAiApi(): Promise<void>;
  close(): Promise<void>;
}

type RelayResult = { claimed: number; published: number; failed: number; rejectedBySourceAuthority: number };

async function drainRelay(name: string, once: () => Promise<RelayResult>): Promise<number> {
  let published = 0;
  for (let i = 0; i < 50; i += 1) {
    const r = await once();
    if (r.failed !== 0 || r.rejectedBySourceAuthority !== 0) {
      throw new Error(`${name} relay error: failed=${r.failed}, rejected=${r.rejectedBySourceAuthority}`);
    }
    published += r.published;
    if (r.claimed === 0) return published;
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
    publisher: "W10-X Yayınevi",
    type,
    durationMin: 130,
    totalQuestions: 60,
    note: null,
    subjectResults,
    topicResults: [],
  };
}

export async function startW10XEnvironment(): Promise<W10XEnvironment> {
  const userId = randomUUID();
  const eUserId = randomUUID();
  const eToken = `w10x-outage-learner-${eUserId}`;

  const [progressDb, plannerDb, examsDb, backboneDb, l4Db, aiDb] = await Promise.all([
    createTestProgressDatabase(),
    createTestPlannerDatabase(),
    createTestExamsDatabase(),
    createTestEventBackbone(),
    createTestL4Database(),
    createTestAiDatabase(),
  ]);

  const sqlRecorders = {
    ai: wrapSqlRecorder(aiDb.sql),
    progress: wrapSqlRecorder(progressDb.sql),
    planner: wrapSqlRecorder(plannerDb.sql),
    exams: wrapSqlRecorder(examsDb.sql),
    backbone: wrapSqlRecorder(backboneDb.sql),
    l4: wrapSqlRecorder(l4Db.sql),
  };

  // Start from empty outbox queues on any persistent test DB.
  await sqlRecorders.progress.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  await sqlRecorders.planner.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  await sqlRecorders.exams.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;

  const progressRepos: ProgressRepositories = createPostgresProgressRepositories(sqlRecorders.progress.sql);
  const plannerRepo = new PostgresPlannerRepository(sqlRecorders.planner.sql);
  const examsRepo = new PostgresExamsRepository(sqlRecorders.exams.sql);
  const settingsRepo = new InMemorySettingsRepository();
  const curriculum = new CanonicalPlannerCurriculumProvider();

  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(eToken, { sub: eUserId, email: `${eUserId}@w10x.kpss.test`, role: "authenticated" });

  // Real owner HTTP apps.
  const progressApp: ProgressAppInstance = createProgressApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-progress-w10x",
      serviceAuthCallersJson: JSON.stringify({
        "read-api": READ_API_TO.progress,
        "ai-api": W10X_AI_CALLER_SECRETS.progress,
      }),
    },
    verifier,
    repositories: progressRepos,
  });

  const plannerApp: PlannerAppInstance = createPlannerApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-planner-w10x",
      serviceAuthCallersJson: JSON.stringify({
        "read-api": READ_API_TO.planner,
        "ai-api": W10X_AI_CALLER_SECRETS.planner,
      }),
    },
    verifier,
    repository: plannerRepo,
    clock: new MockPlannerClock(W10X_TODAY),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });

  const examsApp: ExamsAppInstance = createExamsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-exams-w10x",
      serviceAuthCallersJson: JSON.stringify({
        "read-api": READ_API_TO.exams,
        "ai-api": W10X_AI_CALLER_SECRETS.exams,
      }),
    },
    verifier,
    repository: examsRepo,
  });

  const settingsApp: SettingsAppInstance = createSettingsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-settings-w10x",
      serviceAuthCallersJson: JSON.stringify({
        "ai-api": W10X_AI_CALLER_SECRETS.settings,
      }),
    },
    verifier,
    repository: settingsRepo,
  });

  const contentApp: ContentAppInstance = createContentApp({
    config: { port: 0, environment: "test", serviceName: "kpss-content-w10x" },
  });

  const platform: TestOwner = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const id = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId: id, eligible: true });
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) {
      return json(res, 200, { userId: id, preparationId: W10X_PREP_ID, origin: "migration_baseline" });
    }
    return json(res, 500, {});
  });

  const readServer: HttpServer = createReadApiServer({
    sql: sqlRecorders.l4.sql,
    serviceAuthCallersJson: JSON.stringify({
      core: CORE_TO_READ_API,
      "ai-api": W10X_AI_CALLER_SECRETS.readApi,
    }),
    aiLearnerContextEnabled: true,
    now: () => W10X_FIXED_NOW,
  });

  const fakeOwner: FakeOwnerCommand = await startFakeOwnerCommand();

  const [progressAddr, plannerAddr, examsAddr, settingsAddr, contentAddr, readAddr] = await Promise.all([
    progressApp.server.listen(0, "127.0.0.1"),
    plannerApp.server.listen(0, "127.0.0.1"),
    examsApp.server.listen(0, "127.0.0.1"),
    settingsApp.server.listen(0, "127.0.0.1"),
    contentApp.server.listen(0, "127.0.0.1"),
    readServer.listen(0, "127.0.0.1"),
  ]);

  const ownerUrls = {
    progress: baseOf(progressAddr.port),
    planner: baseOf(plannerAddr.port),
    exams: baseOf(examsAddr.port),
    settings: baseOf(settingsAddr.port),
    content: baseOf(contentAddr.port),
    readApi: baseOf(readAddr.port),
  };

  // Seed read-api through the W4 harness (real owner writes → outbox → relays → backbone → read-api bootstrap).
  const rt = composeReadApiRuntime({
    l4: sqlRecorders.l4.sql,
    backbone: sqlRecorders.backbone.sql,
    platform: { baseUrl: platform.baseUrl, credential: "synthetic-w10x-platform-secret", ...SOURCE_CONFIG },
    progress: { baseUrl: ownerUrls.progress, credential: READ_API_TO.progress, ...SOURCE_CONFIG },
    planner: { baseUrl: ownerUrls.planner, credential: READ_API_TO.planner, ...SOURCE_CONFIG },
    exams: { baseUrl: ownerUrls.exams, credential: READ_API_TO.exams, ...SOURCE_CONFIG },
    analytics: { baseUrl: platform.baseUrl, credential: READ_API_TO.analytics, ...SOURCE_CONFIG },
    batchSize: 200,
  });

  await plannerRepo.ensureProvisioned(userId, W10X_PROGRAM_START, curriculum);
  await progressRepos.studySessions.createStudySession(userId, {
    subjectId: "matematik",
    topicId: "problemler",
    questionCount: 20,
    correct: 16,
    wrong: 3,
    blank: 1,
    durationMin: 30,
    date: W10X_TODAY,
  });
  await progressRepos.studySessions.createStudySession(userId, {
    subjectId: "turkce",
    topicId: "paragraf",
    questionCount: 30,
    correct: 25,
    wrong: 3,
    blank: 2,
    durationMin: 40,
    date: "2026-07-24",
  });
  await progressRepos.sr.createSrItem(userId, { refType: "konu", topicId: "problemler", nextReviewDate: W10X_TODAY });
  await progressRepos.wrongAnswers.createWrongAnswer(userId, {
    subjectId: "matematik",
    topicId: "problemler",
    mistakeReason: "islem_hatasi",
    correctReasoning: "W10-X sentetik yanlış kaydı.",
    difficulty: "orta",
    tags: [],
    source: null,
    photoPath: null,
  });
  await examsRepo.createExam(
    userId,
    examRequest("2026-07-24", "W10-X Deneme 1", "genel_deneme", [
      { subjectId: "turkce", correct: 25, wrong: 4, blank: 1 },
      { subjectId: "matematik", correct: 22, wrong: 4, blank: 4 },
    ]),
  );
  await settingsRepo.createDefaultSettings(userId, { examDate: "2026-10-04" });

  // Drain outbox → backbone → WARMING buffer, then bootstrap all 4 AI sources.
  await drainRelay("progress", () =>
    progressRelayDrainOnce(sqlRecorders.progress.sql, new ProgressBackbone(sqlRecorders.backbone.sql), { batchSize: 200 }),
  );
  await drainRelay("planner", () =>
    plannerRelayDrainOnce(sqlRecorders.planner.sql, new PlannerBackbone(sqlRecorders.backbone.sql), { batchSize: 200 }),
  );
  await drainRelay("exams", () =>
    examsRelayDrainOnce(sqlRecorders.exams.sql, new ExamsBackbone(sqlRecorders.backbone.sql), { batchSize: 200 }),
  );
  await consumeAll(rt);

  await rt.plannerOrchestrator.bootstrapLearner({ userId });
  await rt.orchestrator.bootstrapLearner({ userId });
  await rt.examsOrchestrator.bootstrapLearner({ userId });
  await rt.reviewItemsOrchestrator.bootstrapLearner({ userId });
  await consumeAll(rt);

  // Confirm read-api is READY before starting ai-api.
  const verifyReadClient = createReadApiAiContextClient(
    createOwnerHttpClient({ baseUrl: ownerUrls.readApi, credential: W10X_AI_CALLER_SECRETS.readApi, timeoutMs: 5_000 }),
  );
  const seededReadModel = await verifyReadClient.getAiLearnerContext(userId);
  if (!seededReadModel || !isGetAiLearnerContextResponse(seededReadModel) || seededReadModel.status !== "ready") {
    throw new Error(`W10-X setup expected ready read-api projection, got ${JSON.stringify(seededReadModel)}`);
  }
  if (seededReadModel.preparationId !== W10X_PREP_ID) {
    throw new Error(`W10-X setup expected preparationId ${W10X_PREP_ID}, got ${String(seededReadModel.preparationId)}`);
  }
  if (seededReadModel.sources.length !== AI_LEARNER_CONTEXT_SOURCE_NAMES.length) {
    throw new Error("W10-X setup expected all AI learner context sources");
  }

  // Seed outage learner for E's owner flows.
  await plannerRepo.ensureProvisioned(eUserId, W10X_TODAY, curriculum);
  const todayDay = await plannerRepo.getProgramDayByDate(eUserId, W10X_TODAY);
  const eTaskId = todayDay?.tasks[0]?.id ?? "";
  if (!eTaskId) throw new Error("W10-X setup failed to provision planner today task for outage learner");
  await settingsRepo.createDefaultSettings(eUserId, { examDate: "2026-10-04" });
  const eSrItem = await progressRepos.sr.createSrItem(eUserId, {
    refType: "konu",
    topicId: "sayi-basamaklari",
    nextReviewDate: W10X_TODAY,
  });

  // Recording proxy on EVERY ai-api upstream.
  const proxies = {
    readApi: await startRecordingProxy("readApi", ownerUrls.readApi),
    progress: await startRecordingProxy("progress", ownerUrls.progress),
    settings: await startRecordingProxy("settings", ownerUrls.settings),
    exams: await startRecordingProxy("exams", ownerUrls.exams),
    planner: await startRecordingProxy("planner", ownerUrls.planner),
    content: await startRecordingProxy("content", ownerUrls.content),
    fakeOwner: await startRecordingProxy("fakeOwner", fakeOwner.baseUrl),
  };

  const promptRecorder = createRecordingCoachProviders();

  // Tool gateway wired with T's deduplicating fake owner (via recording proxy) and server-derived scope from read-api.
  const readApiScopeClient = createReadApiAiContextClient(
    createOwnerHttpClient({
      baseUrl: proxies.readApi.baseUrl,
      credential: W10X_AI_CALLER_SECRETS.readApi,
      timeoutMs: 3_000,
    }),
  );
  const fakeOwnerClient = createOwnerHttpClient({
    baseUrl: proxies.fakeOwner.baseUrl,
    credential: W10X_AI_CALLER_SECRETS.fakeOwner,
    timeoutMs: 200,
  });
  const toolGateway = createToolGateway(
    { toolsEnabled: true },
    {
      registry: createToolRegistry([
        {
          name: "planner.move_task",
          version: 1,
          argsSchema: z
            .object({
              taskId: z.string().uuid(),
              targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            })
            .strict() as unknown as Parameters<typeof createToolRegistry>[0][number]["argsSchema"],
          uuidArgKeys: ["taskId"],
          target: { owner: "planner", path: W10X_MOVE_TASK_PATH },
          confirmation: "confirm_required",
        },
      ]),
      ownerCommandPort: createOwnerCommandPort({ planner: fakeOwnerClient }),
      resolveScope: async (targetUserId: string) => {
        const ctx = await readApiScopeClient.getAiLearnerContext(targetUserId);
        return { userId: targetUserId, preparationId: ctx?.preparationId ?? null };
      },
      now: () => W10X_FIXED_NOW,
    },
  );

  const orchestration = validateAiOrchestrationConfig(
    loadOrchestrationConfig({
      AI_COACH_ORCHESTRATION_ENABLED: "true",
      AI_CONTEXT_SOURCE: "projection",
      AI_RETRIEVAL_ENABLED: "true",
      AI_TOOLS_ENABLED: "true",
      AI_API_READ_API_BASE_URL: proxies.readApi.baseUrl,
      AI_API_READ_API_SERVICE_SECRET: W10X_AI_CALLER_SECRETS.readApi,
      AI_API_PROGRESS_BASE_URL: proxies.progress.baseUrl,
      AI_API_PROGRESS_SERVICE_SECRET: W10X_AI_CALLER_SECRETS.progress,
      AI_API_SETTINGS_BASE_URL: proxies.settings.baseUrl,
      AI_API_SETTINGS_SERVICE_SECRET: W10X_AI_CALLER_SECRETS.settings,
      AI_API_EXAMS_BASE_URL: proxies.exams.baseUrl,
      AI_API_EXAMS_SERVICE_SECRET: W10X_AI_CALLER_SECRETS.exams,
      AI_API_PLANNER_BASE_URL: proxies.planner.baseUrl,
      AI_API_PLANNER_SERVICE_SECRET: W10X_AI_CALLER_SECRETS.planner,
      AI_API_CONTENT_BASE_URL: proxies.content.baseUrl,
    }),
  );

  const aiApp = createAiApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-ai-api-w10x",
      fakeAiEnabled: true,
      serviceAuthCallersJson: JSON.stringify({ core: W10X_CORE_TO_AI_SECRET }),
      orchestration,
    },
    sql: sqlRecorders.ai.sql,
    verifier,
    coachProviders: promptRecorder.providers,
    toolGateway,
    clock: () => W10X_FIXED_NOW,
  });

  const aiAddr = await aiApp.server.listen(0, "127.0.0.1");
  const aiApiBaseUrl = baseOf(aiAddr.port);

  // Build retrieval index from content-api's baked generation through the recording proxy.
  const refreshOutcome = await aiApp.retrieval.refresh();
  if (refreshOutcome.kind !== "swapped") {
    throw new Error(`W10-X retrieval refresh failed: ${JSON.stringify(refreshOutcome)}`);
  }

  let aiClosed = false;
  const killAiApi = async (): Promise<void> => {
    if (aiClosed) return;
    aiClosed = true;
    await aiApp.close();
  };

  return {
    userId,
    eLearner: {
      userId: eUserId,
      token: eToken,
      srItemId: eSrItem.id,
      taskId: eTaskId,
    },
    aiApiBaseUrl,
    aiApp,
    contentApp,
    fakeOwner,
    ownerUrls,
    proxies,
    sqlRecorders,
    promptRecorder,
    resetAllRecorders() {
      for (const p of Object.values(proxies)) p.reset();
      for (const s of Object.values(sqlRecorders)) s.reset();
      promptRecorder.reset();
    },
    allProxyRequests() {
      return Object.values(proxies).flatMap((p) => [...p.requests]);
    },
    killAiApi,
    async close() {
      await killAiApi().catch(() => undefined);
      await Promise.allSettled([
        ...Object.values(proxies).map((p) => p.close()),
        fakeOwner.close(),
        readServer.close(),
        platform.close(),
        progressApp.close(),
        plannerApp.close(),
        examsApp.close(),
        settingsApp.close(),
        contentApp.close(),
      ]);
      await Promise.allSettled([
        aiDb.close(),
        progressDb.close(),
        plannerDb.close(),
        examsDb.close(),
        backboneDb.close(),
        l4Db.close(),
      ]);
    },
  };
}
