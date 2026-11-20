/**
 * W10-A2 — `POST /v1/internal/ai/coach/ask` (WAVE10 §4 W10-A2 tests, D-W10-5).
 *
 *  - absent (404) without `AI_COACH_ORCHESTRATION_ENABLED`;
 *  - with the flag, ONLY the workload `core` is served; `read-api`, another registered workload, an unknown caller and a
 *    bearer-only call are all refused with the same 403 text as an invalid credential;
 *  - a non-UUID `userId` or an extra body field is 400;
 *  - the stream is `token…` then exactly one `done { threadId, message }` (contract-valid); the user and assistant
 *    messages are persisted once each; exactly one rate-limit consume per ask;
 *  - a provider failure gives one `error` event (safe text) and NO assistant row;
 *  - an enabled coach without the AI database refuses to start; the retrieval port's lifecycle is owned by the wiring.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  AI_COACH_ASK_ROUTE_PATH,
  isAiCoachAskStreamEvent,
  isAiCoachAskStreamSequence,
  type AiCoachAskStreamEvent,
} from "@kpss/contracts";

import { InMemoryAiPersistenceRepository } from "../adapters/in-memory-ai-persistence-repository.js";
import { createAiApp, type AiAppInstance, type AiAppOptions } from "../app.js";
import { AiOrchestrationConfigError, loadOrchestrationConfig, type AiOrchestrationConfig } from "../config.js";
import type { CoachProviderSet } from "../orchestration/coach-service.js";
import type { LearnerContextSource } from "../orchestration/ports.js";
import type { AiCoachContext, AiProvider, AiProviderInput, AiProviderResponse, FastAiCoachContext } from "../orchestration/types.js";
import { FakeClassifySafetyProvider } from "../providers/fake-capability-providers.js";
import { FakeAiProvider, FakeMultimodalProvider } from "../providers/fake-ai-provider.js";
import { COACH_ASK_FALLBACK_ERROR_TEXT } from "../routes/internal-coach.js";
import type { ManagedRetrievalPort, RefreshOutcome, RetrievalIndexStatus } from "../retrieval/index.js";

const CORE_SECRET = "synthetic-w10a2-core-to-ai-credential";
const READ_API_SECRET = "synthetic-w10a2-read-api-to-ai-credential";
const PLANNER_SECRET = "synthetic-w10a2-planner-to-ai-credential";
const CALLERS_JSON = JSON.stringify({ core: CORE_SECRET, "read-api": READ_API_SECRET, "planner-api": PLANNER_SECRET });
const BEARER = "w10a2-learner-bearer";
const DENIAL = "Invalid service authentication credential.";

let userCounter = 0;
function nextUserId(): string {
  userCounter += 1;
  return `a2a2a2a2-0000-4000-8000-${String(userCounter).padStart(12, "0")}`;
}

/** The validated coach-on configuration (owner source; endpoints are never contacted: the context source is a fake). */
function coachOnOrchestration(overrides: Record<string, string> = {}): AiOrchestrationConfig {
  return loadOrchestrationConfig({
    AI_COACH_ORCHESTRATION_ENABLED: "true",
    AI_API_PROGRESS_BASE_URL: "http://127.0.0.1:9",
    AI_API_PROGRESS_SERVICE_SECRET: "p",
    AI_API_EXAMS_BASE_URL: "http://127.0.0.1:9",
    AI_API_EXAMS_SERVICE_SECRET: "e",
    AI_API_PLANNER_BASE_URL: "http://127.0.0.1:9",
    AI_API_PLANNER_SERVICE_SECRET: "pl",
    AI_API_SETTINGS_BASE_URL: "http://127.0.0.1:9",
    AI_API_SETTINGS_SERVICE_SECRET: "s",
    ...overrides,
  });
}

const FAST_CONTEXT: FastAiCoachContext = {
  snapshotDate: "2026-03-10",
  todayQuestions: 0,
  todayStudyMinutes: 0,
  dueReviewsCount: 0,
  priorityTopics: [],
  todayTasks: [],
};
const DEEP_CONTEXT: AiCoachContext = {
  snapshotDate: "2026-03-10",
  examCountdownDays: null,
  targetExamDate: null,
  studyStreakDays: 0,
  recentStudySummary: { periodDays: 14, totalQuestions: 0, correctCount: 0, wrongCount: 0, blankCount: 0, totalStudyMinutes: 0, successRatePercentage: 0 },
  subjectPerformance: [],
  weakestTopics: [],
  recentExams: [],
  spacedRepetitionBacklog: { totalDueCount: 0, dueItemsPreview: [] },
  wrongAnswersBacklog: { unresolvedCount: 0, recentReasons: [] },
  todayProgram: { dayNumber: null, isRestDay: false, tasks: [] },
};
const STATIC_CONTEXT: LearnerContextSource = {
  async load(_userId, _today, profile) {
    return profile === "fast" ? { profile: "fast", context: FAST_CONTEXT } : { profile: "deep", context: DEEP_CONTEXT };
  },
};

class FailingProvider implements AiProvider {
  readonly provider = "fake";
  readonly model = "fake-failing";
  async generateText(_input: AiProviderInput): Promise<AiProviderResponse> {
    void _input;
    throw new Error("upstream exploded: raw provider detail");
  }
}

function providerSet(text: (role: string) => AiProvider): CoachProviderSet {
  const safety = new FakeClassifySafetyProvider();
  return { text, vision: () => new FakeMultimodalProvider(), safety: () => safety };
}

const STREAMING_PROVIDERS = providerSet(() => new FakeAiProvider({ model: "fake-coach", latencyMs: 0 }));

const apps: AiAppInstance[] = [];
afterEach(async () => {
  while (apps.length > 0) await apps.pop()!.close();
  vi.restoreAllMocks();
});

async function start(options: Partial<AiAppOptions> & { orchestration?: AiOrchestrationConfig }): Promise<{ app: AiAppInstance; url: string }> {
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(BEARER, { sub: nextUserId(), email: "learner@kpss.test", role: "authenticated" });
  const { orchestration, ...rest } = options;
  const app = createAiApp({
    config: {
      port: 0,
      environment: "test",
      fakeAiEnabled: true,
      serviceAuthCallersJson: CALLERS_JSON,
      ...(orchestration ? { orchestration } : {}),
    },
    verifier,
    coachContextSource: STATIC_CONTEXT,
    coachProviders: STREAMING_PROVIDERS,
    clock: () => new Date("2026-03-10T09:00:00Z"),
    ...rest,
  });
  apps.push(app);
  const { port } = await app.server.listen(0);
  return { app, url: `http://127.0.0.1:${port}` };
}

function workloadHeaders(caller: string, credential: string): Record<string, string> {
  return { "content-type": "application/json", "x-service-caller": caller, "x-service-auth": credential };
}

async function ask(url: string, headers: Record<string, string>, body: unknown): Promise<Response> {
  return fetch(`${url}${AI_COACH_ASK_ROUTE_PATH}`, { method: "POST", headers, body: JSON.stringify(body) });
}

function parseNdjson(text: string): AiCoachAskStreamEvent[] {
  return text
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as AiCoachAskStreamEvent);
}

describe("W10-A2 coach route — mounting and authorization", () => {
  it("is absent (404) without AI_COACH_ORCHESTRATION_ENABLED, even for core", async () => {
    const { app, url } = await start({ repo: new InMemoryAiPersistenceRepository() });
    expect(app.config.orchestration.coachOrchestrationEnabled).toBe(false);
    expect(app.coachService).toBeUndefined();
    const res = await ask(url, workloadHeaders("core", CORE_SECRET), { userId: nextUserId(), message: "Merhaba" });
    expect(res.status).toBe(404);
  });

  it("with the flag, only core is served; read-api, another workload, an unknown caller and a bearer-only call get the invalid-credential 403", async () => {
    const repo = new InMemoryAiPersistenceRepository();
    const { url } = await start({ repo, orchestration: coachOnOrchestration() });
    const body = { userId: nextUserId(), message: "Merhaba" };

    const denied: Array<[string, Record<string, string>]> = [
      ["read-api", workloadHeaders("read-api", READ_API_SECRET)],
      ["planner-api (registered, not allowlisted)", workloadHeaders("planner-api", PLANNER_SECRET)],
      ["unknown caller", workloadHeaders("stranger-api", CORE_SECRET)],
      ["core with a wrong credential", workloadHeaders("core", READ_API_SECRET)],
      ["bearer only", { "content-type": "application/json", authorization: `Bearer ${BEARER}` }],
      ["no credential", { "content-type": "application/json" }],
    ];
    for (const [label, headers] of denied) {
      const res = await ask(url, headers, body);
      expect(res.status, label).toBe(403);
      expect(JSON.stringify(await res.json()), label).toContain(DENIAL);
    }
    expect((await repo.listThreads(body.userId)).length).toBe(0);

    const ok = await ask(url, workloadHeaders("core", CORE_SECRET), body);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toContain("application/x-ndjson");
    expect(ok.headers.get("cache-control")).toBe("no-store");
    await ok.text();
  });

  it("rejects a non-UUID userId, an extra body field, a missing message and a non-JSON body with 400 (after auth)", async () => {
    const { url } = await start({ repo: new InMemoryAiPersistenceRepository(), orchestration: coachOnOrchestration() });
    const headers = workloadHeaders("core", CORE_SECRET);
    for (const body of [
      { userId: "not-a-uuid", message: "Merhaba" },
      { userId: nextUserId(), message: "Merhaba", extra: true },
      { userId: nextUserId(), message: "Merhaba", imageDataUrl: "data:image/png;base64,AAAA" },
      { userId: nextUserId() },
      { userId: nextUserId(), message: "" },
      { userId: nextUserId(), message: "x", threadId: "nope" },
    ]) {
      const res = await ask(url, headers, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(await res.text()).not.toContain(String((body as { userId?: string }).userId));
    }
    const text = await fetch(`${url}${AI_COACH_ASK_ROUTE_PATH}`, { method: "POST", headers: { ...headers, "content-type": "text/plain" }, body: "hi" });
    expect(text.status).toBe(400);
  });
});

describe("W10-A2 coach route — stream, persistence and rate limiting", () => {
  it("streams token… then one done{threadId}; persists the user and assistant messages once each; consumes one rate-limit unit", async () => {
    const repo = new InMemoryAiPersistenceRepository();
    const rateLimitSpy = vi.spyOn(repo, "checkAndConsumeRateLimit");
    const appendSpy = vi.spyOn(repo, "appendMessage");
    const usageSpy = vi.spyOn(repo, "recordUsage");
    const { url } = await start({ repo, orchestration: coachOnOrchestration() });
    const userId = nextUserId();

    const res = await ask(url, workloadHeaders("core", CORE_SECRET), { userId, message: "Bugün ne çalışmalıyım?" });
    expect(res.status).toBe(200);
    const events = parseNdjson(await res.text());

    expect(isAiCoachAskStreamSequence(events)).toBe(true);
    expect(events.every(isAiCoachAskStreamEvent)).toBe(true);
    const tokens = events.filter((e) => e.type === "token");
    expect(tokens.length).toBeGreaterThan(0);
    const done = events[events.length - 1]!;
    if (done.type !== "done") throw new Error("expected a terminal done event");
    expect(tokens.map((t) => (t.type === "token" ? t.text : "")).join("")).toBe(done.message.content);
    expect(done.message.userId).toBe(userId);
    expect(done.message.role).toBe("assistant");
    expect(done.usage?.totalTokens).toBeGreaterThan(0);

    expect(rateLimitSpy).toHaveBeenCalledTimes(1);
    expect(appendSpy.mock.calls.map((c) => c[2].role)).toEqual(["user", "assistant"]);
    const messages = await repo.listMessages(userId, done.threadId);
    expect(messages.items.map((m) => m.role).sort()).toEqual(["assistant", "user"]);
    expect(usageSpy).toHaveBeenCalledTimes(1);

    // A second ask on the same thread continues it (one more consume, two more rows).
    const again = await ask(url, workloadHeaders("core", CORE_SECRET), { userId, threadId: done.threadId, message: "Peki yarın?" });
    const againEvents = parseNdjson(await again.text());
    expect(againEvents[againEvents.length - 1]!.type).toBe("done");
    expect(rateLimitSpy).toHaveBeenCalledTimes(2);
    expect((await repo.listMessages(userId, done.threadId)).items).toHaveLength(4);
  });

  it("a provider error gives exactly one safe error event and no assistant row", async () => {
    const repo = new InMemoryAiPersistenceRepository();
    const appendSpy = vi.spyOn(repo, "appendMessage");
    const usageSpy = vi.spyOn(repo, "recordUsage");
    const { url } = await start({
      repo,
      orchestration: coachOnOrchestration(),
      coachProviders: providerSet(() => new FailingProvider()),
    });
    const userId = nextUserId();

    const res = await ask(url, workloadHeaders("core", CORE_SECRET), { userId, message: "Bugün ne çalışmalıyım?" });
    expect(res.status).toBe(200);
    const text = await res.text();
    const events = parseNdjson(text);
    expect(events).toEqual([{ type: "error", message: COACH_ASK_FALLBACK_ERROR_TEXT }]);
    expect(isAiCoachAskStreamSequence(events)).toBe(true);
    expect(text).not.toContain("raw provider detail");
    expect(appendSpy.mock.calls.map((c) => c[2].role)).toEqual(["user"]);
    expect(usageSpy).toHaveBeenCalledTimes(1);
    expect(usageSpy.mock.calls[0]![0].status).toBe("provider_error");
  });

  it("a coach domain error (unknown thread) is passed through as its own safe text", async () => {
    const { url } = await start({ repo: new InMemoryAiPersistenceRepository(), orchestration: coachOnOrchestration() });
    const res = await ask(url, workloadHeaders("core", CORE_SECRET), {
      userId: nextUserId(),
      threadId: "99999999-9999-4999-8999-999999999999",
      message: "Merhaba",
    });
    expect(parseNdjson(await res.text())).toEqual([{ type: "error", message: "Konuşma bulunamadı." }]);
  });
});

describe("W10-A2 wiring — fail closed and lifecycle", () => {
  it("an enabled coach without the AI database refuses to start", () => {
    expect(() =>
      createAiApp({
        config: { port: 0, environment: "test", fakeAiEnabled: true, databaseUrl: undefined, orchestration: coachOnOrchestration() },
        coachContextSource: STATIC_CONTEXT,
      }),
    ).toThrow(AiOrchestrationConfigError);
  });

  it("an injected orchestration configuration is validated like the environment's (vector retrieval refused)", () => {
    expect(() =>
      createAiApp({
        config: { port: 0, environment: "test", fakeAiEnabled: true, orchestration: { ...coachOnOrchestration(), retrievalVectorEnabled: true } },
        repo: new InMemoryAiPersistenceRepository(),
      }),
    ).toThrow(AiOrchestrationConfigError);
  });

  it("the wiring never starts the retrieval port by itself and stops it on close; the defaults are disabled", async () => {
    const calls: string[] = [];
    const status: RetrievalIndexStatus = { state: "DISABLED", generationId: null, documentCount: 0, lastOutcome: null, lastIncident: null };
    const port: ManagedRetrievalPort = {
      async search() {
        return { degraded: "NO_INDEX" } as const;
      },
      start: () => calls.push("start"),
      stop: () => calls.push("stop"),
      async refresh(): Promise<RefreshOutcome> {
        calls.push("refresh");
        return { kind: "disabled" };
      },
      status: () => status,
    };
    const app = createAiApp({ config: { port: 0, environment: "test", fakeAiEnabled: true }, retrieval: port });
    await app.server.listen(0);
    expect(app.retrieval).toBe(port);
    expect(calls).toEqual([]);
    await app.close();
    expect(calls).toEqual(["stop"]);

    const defaults = createAiApp({ config: { port: 0, environment: "test", fakeAiEnabled: true } });
    apps.push(defaults);
    await defaults.server.listen(0);
    expect(defaults.retrieval.status().state).toBe("DISABLED");
    expect(await defaults.toolGateway.propose({ userId: nextUserId(), threadId: "t", assistantTurnId: "a", callIndex: 0, toolName: "x.y", args: {} })).toEqual({
      ok: false,
      code: "TOOLS_DISABLED",
    });
  });
});
