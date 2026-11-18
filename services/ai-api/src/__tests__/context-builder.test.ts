/**
 * W10-A1 — the `owner` learner-context source, its owner transport and its startup configuration.
 *
 *  - The owner source calls EXACTLY Core's owner routes per profile (request recorder), as caller `ai-api` with each
 *    owner's own pair credential, and never anything else.
 *  - An owner timeout / failure degrades a field exactly as Core's client does.
 *  - `owner-http.ts` keeps the workload headers un-overridable, follows no redirect and bounds the body.
 *  - `config.ts` refuses to start on an enabled source without its owner credential, a half pair, a bad flag, or the
 *    vector port switched on; every new capability defaults to off.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  AiOrchestrationConfigError,
  DEFAULT_AI_RETRIEVAL_POLL_MS,
  loadOrchestrationConfig,
  validateAiOrchestrationConfig,
} from "../config.js";
import {
  buildOwnerAiCoachContext,
  buildOwnerFastAiCoachContext,
  createOwnerContextClients,
  createOwnerLearnerContextSource,
  OwnerContextConfigurationError,
  type OwnerContextClients,
} from "../orchestration/context-builder.js";
import { createExamsAiContextClient } from "../sources/exams-ai-context-client.js";
import { createOwnerHttpClient, createPublicHttpClient, OwnerHttpUsageError } from "../sources/owner-http.js";
import { createPlannerTodayClient } from "../sources/planner-today-client.js";
import { createProgressAiContextClient } from "../sources/progress-ai-context-client.js";
import { createSettingsUserClient } from "../sources/settings-user-client.js";

const USER_ID = "22222222-2222-4222-8222-222222222222";
const TODAY = "2026-03-10";

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | "hang";

interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly query: Record<string, string>;
  readonly headers: Record<string, string | string[] | undefined>;
}

const recorded: RecordedRequest[] = [];
let replies = new Map<string, Reply>();
const hanging = new Set<ServerResponse>();
let server: Server;
let baseUrl: string;

const PROGRESS_DTO = {
  todayQuestions: 40,
  todayStudyMinutes: 55,
  dueReviewsCount: 6,
  priorityTopics: [
    { topicId: "sozcukte-anlam", wrongCount: 4 },
    { topicId: "unknown-topic-key", wrongCount: 3 },
  ],
  weakTopics: [
    { topicId: "sozcukte-anlam", wrongCount: 12 },
    { topicId: "unknown-topic-key", wrongCount: 9 },
  ],
  srBacklogCount: 2,
  waBacklogCount: 11,
  studySummary: { totalQuestions: 120, correctCount: 80, wrongCount: 30, blankCount: 10, totalStudyMinutes: 300 },
};

const EXAMS_DTO = { recentExams: [{ name: "Deneme 1", date: "2026-03-01", totalNet: 71.256, durationMin: 130 }] };

const PLANNER_DTO = {
  todayDate: TODAY,
  programDay: {
    id: "d1",
    userId: USER_ID,
    date: TODAY,
    dayNumber: 12,
    phase: "temel",
    isBuffer: false,
    isExamDay: false,
    isRestDay: false,
    tasks: [
      { title: "Paragraf 40 soru", subjectKey: null, status: "tamamlandi" },
      { title: "Türev tekrar", subjectKey: "matematik", status: "bekliyor" },
    ],
  },
  pendingTasksCount: 0,
  completedTasksCount: 1,
  isBufferDay: false,
  isRestDay: false,
  isExamDay: false,
};

const SETTINGS_DTO = { userId: USER_ID, examDate: "2026-10-04", targetNetTotal: 80, targetNets: {}, dailyReviewCap: 50, srDebtThreshold: 100, theme: "dark" };

function defaultReplies(): Map<string, Reply> {
  return new Map<string, Reply>([
    ["/v1/internal/progress/ai-context", { status: 200, body: PROGRESS_DTO }],
    ["/v1/internal/exams/ai-context", { status: 200, body: EXAMS_DTO }],
    ["/v1/planner/today", { status: 200, body: PLANNER_DTO }],
    ["/v1/internal/settings/user", { status: 200, body: SETTINGS_DTO }],
  ]);
}

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    recorded.push({
      method: req.method ?? "",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      headers: { ...req.headers },
    });
    const reply = replies.get(url.pathname) ?? { status: 404, body: { error: "not found" } };
    if (reply === "hang") {
      hanging.add(res);
      return;
    }
    res.writeHead(reply.status, { "content-type": "application/json", ...(reply.headers ?? {}) });
    res.end(reply.body === undefined ? "" : typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(() => {
  recorded.length = 0;
  replies = defaultReplies();
  for (const res of hanging) res.destroy();
  hanging.clear();
});

afterAll(async () => {
  for (const res of hanging) res.destroy();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function ownerEnv(): Record<string, string> {
  return {
    AI_API_PROGRESS_BASE_URL: baseUrl,
    AI_API_PROGRESS_SERVICE_SECRET: "progress-pair-secret",
    AI_API_EXAMS_BASE_URL: baseUrl,
    AI_API_EXAMS_SERVICE_SECRET: "exams-pair-secret",
    AI_API_PLANNER_BASE_URL: baseUrl,
    AI_API_PLANNER_SERVICE_SECRET: "planner-pair-secret",
    AI_API_SETTINGS_BASE_URL: baseUrl,
    AI_API_SETTINGS_SERVICE_SECRET: "settings-pair-secret",
  };
}

function clientsWithTimeout(timeoutMs: number): OwnerContextClients {
  return {
    progress: createProgressAiContextClient(createOwnerHttpClient({ baseUrl, credential: "progress-pair-secret", timeoutMs })),
    exams: createExamsAiContextClient(createOwnerHttpClient({ baseUrl, credential: "exams-pair-secret", timeoutMs })),
    planner: createPlannerTodayClient(createOwnerHttpClient({ baseUrl, credential: "planner-pair-secret", timeoutMs })),
    settings: createSettingsUserClient(createOwnerHttpClient({ baseUrl, credential: "settings-pair-secret", timeoutMs })),
  };
}

replies = defaultReplies();

describe("W10-A1 owner context source — outbound set (request recorder)", () => {
  it("deep profile calls exactly the four Core owner routes, GET, as caller ai-api with each owner's credential", async () => {
    const source = createOwnerLearnerContextSource(
      createOwnerContextClients(validateAiOrchestrationConfig(loadOrchestrationConfig(ownerEnv()))),
    );
    const loaded = await source.load(USER_ID, TODAY, "deep");
    expect(loaded.profile).toBe("deep");

    const calls = recorded.map((r) => `${r.method} ${r.path}`).sort();
    expect(calls).toEqual([
      "GET /v1/internal/exams/ai-context",
      "GET /v1/internal/progress/ai-context",
      "GET /v1/internal/settings/user",
      "GET /v1/planner/today",
    ]);

    const byPath = new Map(recorded.map((r) => [r.path, r]));
    expect(byPath.get("/v1/internal/progress/ai-context")?.query).toEqual({ userId: USER_ID, today: TODAY });
    expect(byPath.get("/v1/internal/exams/ai-context")?.query).toEqual({ userId: USER_ID, limit: "5" });
    expect(byPath.get("/v1/planner/today")?.query).toEqual({ userId: USER_ID });
    expect(byPath.get("/v1/internal/settings/user")?.query).toEqual({ userId: USER_ID });

    const credentials: Record<string, string> = {
      "/v1/internal/progress/ai-context": "progress-pair-secret",
      "/v1/internal/exams/ai-context": "exams-pair-secret",
      "/v1/planner/today": "planner-pair-secret",
      "/v1/internal/settings/user": "settings-pair-secret",
    };
    for (const request of recorded) {
      expect(request.headers["x-service-caller"]).toBe("ai-api");
      expect(request.headers["x-service-auth"]).toBe(credentials[request.path]);
      expect(request.headers.authorization).toBeUndefined();
      expect(request.headers.cookie).toBeUndefined();
    }
  });

  it("fast profile calls exactly progress ai-context and planner today (Core's FAST_CONTEXT reads)", async () => {
    const source = createOwnerLearnerContextSource(clientsWithTimeout(2_000));
    const loaded = await source.load(USER_ID, TODAY, "fast");
    expect(loaded.profile).toBe("fast");
    expect(recorded.map((r) => `${r.method} ${r.path}`).sort()).toEqual([
      "GET /v1/internal/progress/ai-context",
      "GET /v1/planner/today",
    ]);
  });

  it("maps the owner DTOs exactly as Core does (verbatim legacy heuristics, label-only periodDays)", async () => {
    const deep = await buildOwnerAiCoachContext(clientsWithTimeout(2_000), USER_ID, TODAY);
    expect(deep).toEqual({
      snapshotDate: TODAY,
      examCountdownDays: 208,
      targetExamDate: "2026-10-04",
      studyStreakDays: 5,
      recentStudySummary: {
        periodDays: 14,
        totalQuestions: 120,
        correctCount: 80,
        wrongCount: 30,
        blankCount: 10,
        totalStudyMinutes: 300,
        successRatePercentage: 67,
      },
      subjectPerformance: [],
      weakestTopics: [
        { topicName: "Sözcükte Anlam", subjectName: "Türkçe", wrongCount: 12 },
        { topicName: "unknown-topic-key", subjectName: "Ders", wrongCount: 9 },
      ],
      recentExams: [{ examName: "Deneme 1", date: "2026-03-01", totalNet: 71.26, durationMinutes: 130 }],
      spacedRepetitionBacklog: { totalDueCount: 6, dueItemsPreview: [] },
      wrongAnswersBacklog: { unresolvedCount: 11, recentReasons: [] },
      todayProgram: {
        dayNumber: 12,
        isRestDay: false,
        tasks: [
          { title: "Paragraf 40 soru", subjectName: undefined, isCompleted: true },
          { title: "Türev tekrar", subjectName: "Matematik", isCompleted: false },
        ],
      },
    });

    const fast = await buildOwnerFastAiCoachContext(clientsWithTimeout(2_000), USER_ID, TODAY);
    expect(fast).toEqual({
      snapshotDate: TODAY,
      todayQuestions: 40,
      todayStudyMinutes: 55,
      dueReviewsCount: 6,
      priorityTopics: [
        { topicName: "Sözcükte Anlam", subjectName: "Türkçe" },
        { topicName: "unknown-topic-key", subjectName: "Ders" },
      ],
      todayTasks: [
        { title: "Paragraf 40 soru", subjectName: undefined, isCompleted: true },
        { title: "Türev tekrar", subjectName: "Matematik", isCompleted: false },
      ],
    });
  });
});

describe("W10-A1 owner context source — degrade exactly as Core", () => {
  const EMPTY_DEEP = {
    snapshotDate: TODAY,
    examCountdownDays: null,
    targetExamDate: null,
    studyStreakDays: 0,
    recentStudySummary: {
      periodDays: 14,
      totalQuestions: 0,
      correctCount: 0,
      wrongCount: 0,
      blankCount: 0,
      totalStudyMinutes: 0,
      successRatePercentage: 0,
    },
    subjectPerformance: [],
    weakestTopics: [],
    recentExams: [],
    spacedRepetitionBacklog: { totalDueCount: 0, dueItemsPreview: [] },
    wrongAnswersBacklog: { unresolvedCount: 0, recentReasons: [] },
    todayProgram: { dayNumber: null, isRestDay: false, tasks: [] },
  };

  it("every owner timing out degrades every field to Core's defaults (the ask is not failed)", async () => {
    for (const path of defaultReplies().keys()) replies.set(path, "hang");
    const deep = await buildOwnerAiCoachContext(clientsWithTimeout(150), USER_ID, TODAY);
    expect(deep).toEqual(EMPTY_DEEP);
  });

  it("a single owner timeout degrades only that owner's fields", async () => {
    replies.set("/v1/planner/today", "hang");
    const deep = await buildOwnerAiCoachContext(clientsWithTimeout(150), USER_ID, TODAY);
    expect(deep.todayProgram).toEqual({ dayNumber: null, isRestDay: false, tasks: [] });
    expect(deep.recentStudySummary.totalQuestions).toBe(120);
    expect(deep.recentExams).toHaveLength(1);
    expect(deep.targetExamDate).toBe("2026-10-04");
  });

  it("owner 5xx, 404 and malformed bodies degrade like Core's clients (null / empty exams)", async () => {
    replies.set("/v1/internal/progress/ai-context", { status: 503, body: { error: "down" } });
    replies.set("/v1/internal/settings/user", { status: 404, body: { error: "no settings" } });
    replies.set("/v1/internal/exams/ai-context", { status: 200, body: "{not json" });
    replies.set("/v1/planner/today", { status: 500, body: { error: "boom" } });
    const deep = await buildOwnerAiCoachContext(clientsWithTimeout(2_000), USER_ID, TODAY);
    expect(deep).toEqual(EMPTY_DEEP);
  });

  it("an unreachable owner (connection refused) degrades instead of failing", async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const deadUrl = `http://127.0.0.1:${(closed.address() as AddressInfo).port}`;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    const progress = createProgressAiContextClient(createOwnerHttpClient({ baseUrl: deadUrl, credential: "x", timeoutMs: 1_000 }));
    expect(await progress.getAiContext(USER_ID, TODAY)).toBeNull();
  });
});

describe("W10-A1 owner-http transport", () => {
  it("a caller header can never override the workload identity or add an end-user credential", async () => {
    const http = createOwnerHttpClient({ baseUrl, credential: "the-pair-secret", timeoutMs: 2_000 });
    await http.get({
      path: "/v1/internal/progress/ai-context",
      headers: {
        "X-Service-Auth": "forged",
        "x-service-caller": "core",
        Authorization: "Bearer user-token",
        cookie: "sb=1",
        "x-user-id": USER_ID,
        "if-none-match": "\"g1\"",
      },
    });
    const [request] = recorded;
    expect(request.headers["x-service-caller"]).toBe("ai-api");
    expect(request.headers["x-service-auth"]).toBe("the-pair-secret");
    expect(request.headers.authorization).toBeUndefined();
    expect(request.headers.cookie).toBeUndefined();
    expect(request.headers["x-user-id"]).toBeUndefined();
    expect(request.headers["if-none-match"]).toBe("\"g1\"");
  });

  it("the public client sends no credential at all and exposes response headers (ETag / 304)", async () => {
    replies.set("/v1/content/manifest", { status: 304, headers: { etag: "\"gen-1\"" } });
    const http = createPublicHttpClient({ baseUrl, timeoutMs: 2_000 });
    const result = await http.get({ path: "/v1/content/manifest", headers: { "if-none-match": "\"gen-1\"" } });
    expect(result.kind).toBe("response");
    if (result.kind === "response") {
      expect(result.status).toBe(304);
      expect(result.headers.etag).toBe("\"gen-1\"");
      expect(result.body.state).toBe("empty");
    }
    const [request] = recorded;
    expect(request.headers["x-service-auth"]).toBeUndefined();
    expect(request.headers["x-service-caller"]).toBeUndefined();
  });

  it("never follows a redirect (the workload headers stay on the configured host)", async () => {
    replies.set("/v1/planner/today", { status: 302, headers: { location: "http://example.invalid/steal" } });
    const planner = createPlannerTodayClient(createOwnerHttpClient({ baseUrl, credential: "x", timeoutMs: 2_000 }));
    expect(await planner.getToday(USER_ID)).toBeNull();
    expect(recorded).toHaveLength(1);
  });

  it("an over-bound body is refused, never buffered", async () => {
    replies.set("/v1/internal/settings/user", { status: 200, body: { pad: "x".repeat(4_096) } });
    const http = createOwnerHttpClient({ baseUrl, credential: "x", timeoutMs: 2_000, maxResponseBytes: 1_024 });
    const result = await http.get({ path: "/v1/internal/settings/user" });
    expect(result.kind === "response" && result.body.state).toBe("too_large");
  });

  it("POST carries a JSON body with the workload headers", async () => {
    replies.set("/v1/owner/command", { status: 202, body: { accepted: true } });
    const http = createOwnerHttpClient({ baseUrl, credential: "cmd-secret", timeoutMs: 2_000 });
    const result = await http.post({ path: "/v1/owner/command", body: { operationId: "op-1" } });
    expect(result.kind === "response" && result.status).toBe(202);
    expect(recorded[0].method).toBe("POST");
    expect(recorded[0].headers["content-type"]).toBe("application/json");
    expect(recorded[0].headers["x-service-caller"]).toBe("ai-api");
  });

  it("fails closed on an empty credential, a bad timeout or a relative path", () => {
    expect(() => createOwnerHttpClient({ baseUrl, credential: "", timeoutMs: 1_000 })).toThrow();
    expect(() => createOwnerHttpClient({ baseUrl, credential: "x", timeoutMs: 0 })).toThrow(OwnerHttpUsageError);
    expect(() => createOwnerHttpClient({ baseUrl, credential: "x", timeoutMs: 1_000, maxResponseBytes: 64 * 1024 * 1024 })).toThrow(
      OwnerHttpUsageError,
    );
    const http = createOwnerHttpClient({ baseUrl, credential: "x", timeoutMs: 1_000 });
    return expect(http.get({ path: "relative" })).rejects.toThrow(OwnerHttpUsageError);
  });
});

describe("W10-A1 orchestration configuration (config.ts, D-W10-6)", () => {
  it("every new capability is off by default and the context source defaults to owner", () => {
    const config = validateAiOrchestrationConfig(loadOrchestrationConfig({}));
    expect(config).toEqual({
      coachOrchestrationEnabled: false,
      contextSource: "owner",
      retrievalEnabled: false,
      retrievalVectorEnabled: false,
      retrievalPollMs: DEFAULT_AI_RETRIEVAL_POLL_MS,
      toolsEnabled: false,
      progress: { baseUrl: undefined, serviceSecret: undefined },
      exams: { baseUrl: undefined, serviceSecret: undefined },
      planner: { baseUrl: undefined, serviceSecret: undefined },
      settings: { baseUrl: undefined, serviceSecret: undefined },
      readApi: { baseUrl: undefined, serviceSecret: undefined },
      content: { baseUrl: undefined },
    });
  });

  it("the coach with the owner source refuses to start without every owner credential", () => {
    const env = { ...ownerEnv(), AI_COACH_ORCHESTRATION_ENABLED: "true" };
    expect(() => validateAiOrchestrationConfig(loadOrchestrationConfig(env))).not.toThrow();
    for (const owner of ["PROGRESS", "EXAMS", "PLANNER", "SETTINGS"]) {
      const partial: Record<string, string> = { ...env };
      delete partial[`AI_API_${owner}_BASE_URL`];
      delete partial[`AI_API_${owner}_SERVICE_SECRET`];
      expect(() => validateAiOrchestrationConfig(loadOrchestrationConfig(partial))).toThrow(AiOrchestrationConfigError);
    }
  });

  it("the projection source requires read-api, progress and settings (not exams or planner)", () => {
    const env: Record<string, string> = {
      AI_COACH_ORCHESTRATION_ENABLED: "1",
      AI_CONTEXT_SOURCE: "projection",
      AI_API_PROGRESS_BASE_URL: baseUrl,
      AI_API_PROGRESS_SERVICE_SECRET: "p",
      AI_API_SETTINGS_BASE_URL: baseUrl,
      AI_API_SETTINGS_SERVICE_SECRET: "s",
    };
    expect(() => validateAiOrchestrationConfig(loadOrchestrationConfig(env))).toThrow(/AI_API_READ_API_BASE_URL/);
    env.AI_API_READ_API_BASE_URL = baseUrl;
    env.AI_API_READ_API_SERVICE_SECRET = "r";
    expect(validateAiOrchestrationConfig(loadOrchestrationConfig(env)).contextSource).toBe("projection");
  });

  it("a half-configured owner pair refuses to start even with the coach off, naming keys never values", () => {
    let message = "";
    try {
      validateAiOrchestrationConfig(loadOrchestrationConfig({ AI_API_EXAMS_SERVICE_SECRET: "very-secret-value" }));
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain("AI_API_EXAMS_SERVICE_SECRET");
    expect(message).not.toContain("very-secret-value");
    expect(() => validateAiOrchestrationConfig(loadOrchestrationConfig({ AI_API_PLANNER_BASE_URL: baseUrl }))).toThrow(
      AiOrchestrationConfigError,
    );
  });

  it("refuses an unusable owner base URL (credentials, query, non-http)", () => {
    for (const url of ["ftp://owner", "http://user:pw@owner", "http://owner/?a=1", "not a url"]) {
      expect(() =>
        validateAiOrchestrationConfig(
          loadOrchestrationConfig({ AI_API_PROGRESS_BASE_URL: url, AI_API_PROGRESS_SERVICE_SECRET: "x" }),
        ),
      ).toThrow(AiOrchestrationConfigError);
    }
  });

  it("vector retrieval is refused at startup (no engine), retrieval needs a content base URL", () => {
    expect(() =>
      validateAiOrchestrationConfig(
        loadOrchestrationConfig({ AI_RETRIEVAL_VECTOR_ENABLED: "true", AI_RETRIEVAL_ENABLED: "true", AI_API_CONTENT_BASE_URL: baseUrl }),
      ),
    ).toThrow(/AI_RETRIEVAL_VECTOR_ENABLED/);
    expect(() => validateAiOrchestrationConfig(loadOrchestrationConfig({ AI_RETRIEVAL_ENABLED: "true" }))).toThrow(
      /AI_API_CONTENT_BASE_URL/,
    );
    const ok = validateAiOrchestrationConfig(
      loadOrchestrationConfig({ AI_RETRIEVAL_ENABLED: "true", AI_API_CONTENT_BASE_URL: baseUrl, AI_RETRIEVAL_POLL_MS: "5000" }),
    );
    expect(ok.retrievalEnabled).toBe(true);
    expect(ok.retrievalPollMs).toBe(5_000);
  });

  it("refuses unparsable flags, sources and poll intervals instead of guessing", () => {
    expect(() => loadOrchestrationConfig({ AI_TOOLS_ENABLED: "yes" })).toThrow(AiOrchestrationConfigError);
    expect(() => loadOrchestrationConfig({ AI_CONTEXT_SOURCE: "core" })).toThrow(AiOrchestrationConfigError);
    expect(() => loadOrchestrationConfig({ AI_RETRIEVAL_POLL_MS: "10" })).toThrow(AiOrchestrationConfigError);
    expect(() => loadOrchestrationConfig({ AI_RETRIEVAL_POLL_MS: "1e4" })).toThrow(AiOrchestrationConfigError);
    expect(loadOrchestrationConfig({ AI_TOOLS_ENABLED: "0" }).toolsEnabled).toBe(false);
  });

  it("createOwnerContextClients refuses a configuration without an owner endpoint", () => {
    expect(() => createOwnerContextClients(validateAiOrchestrationConfig(loadOrchestrationConfig({})))).toThrow(
      OwnerContextConfigurationError,
    );
  });
});
