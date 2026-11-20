/**
 * W10-B (WAVE10_EXECUTION_BRIEF §4 "W10-B" tests) — the browser coach stream is the same contract whether Core runs
 * its own orchestrator (flag off) or forwards to ai-api (flag on).
 *
 * Both runs go through Core's real `/api/ai-coach/ask` route handler and the same deterministic fake providers:
 *  - flag OFF: `askAiCoachCore` (Core orchestrator; owner clients and the AI persistence client stubbed with the A1
 *    owner fixtures over an in-memory AI repository);
 *  - flag ON: Core → `aiServiceClient.systemCoachAskStream` → real HTTP → an in-process ai-api: W10-A2's `createAiApp`
 *    (working tree) with `AI_COACH_ORCHESTRATION_ENABLED`, the `owner` context source against the stub owner servers,
 *    service auth `{"core": <secret>}`, its own in-memory repository, the same fake providers and a pinned clock.
 *
 * Asserted per scenario: the browser event-type sequence, the token texts, and the `done` payload shape (keys, value
 * kinds, the assistant content and usage) — or the terminal `error` text — are identical. Ids and timestamps are
 * compared by kind only (each side mints its own).
 *
 * The forwards are counted with a pass-through spy on `systemCoachAskStream`; A2's route answers 403 to any caller
 * but `core`, so every `done` on the flag-on side also proves the caller.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { isAiCoachAskStreamSequence, type AiCoachAskRequest, type TokenVerifier } from "@kpss/contracts";
import * as serverAuth from "@/lib/supabase/server";
import * as rateLimit from "@/lib/rate-limit";
import * as rlsClient from "@/db/rls-client";
import * as providerFactory from "@/lib/ai/provider-factory";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { aiServiceClient } from "@/lib/api-edge/ai-client";
import { AiProviderUnavailableError } from "@/application/ai/errors";
import { POST as aiCoachAskPost } from "@/app/api/ai-coach/ask/route";

import {
  ALL_OWNERS_UP,
  FULL_OWNER_FIXTURES,
  type OwnerStubServer,
  startOwnerStubServer,
  W10_PARITY_INSTANT,
  W10_PARITY_TODAY,
  W10_PARITY_USER_ID,
} from "./fixtures/w10/owner-fixtures";

import { InMemoryAiPersistenceRepository } from "../../services/ai-api/src/adapters/in-memory-ai-persistence-repository.js";
import { loadOrchestrationConfig, validateAiOrchestrationConfig } from "../../services/ai-api/src/config.js";
import { createAiApp, type AiAppInstance } from "../../services/ai-api/src/app.js";
import { AiProviderUnavailableError as AiApiProviderUnavailableError } from "../../services/ai-api/src/orchestration/errors.js";

const SECRET = "w10-b-parity-core-to-ai-secret";
const GENERIC_ERROR = "AI koç yanıt veremedi.";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------------------------------------------------
// Deterministic fake providers (one fresh family per run; identical behaviour on both sides)
// ---------------------------------------------------------------------------------------------------------------------

type Failure = "none" | "fast-hard" | "all-unavailable";

function providerFamily(failure: Failure, sideUnavailable: () => Error) {
  const hard = () => new Error("non-fallback provider failure");
  const streaming = (role: string, chunks: string[], tokens: number) => ({
    provider: "fake",
    model: `fake-${role}`,
    async generateText(input: { maxTokens?: number }) {
      if (failure === "all-unavailable") throw sideUnavailable();
      if (role === "fastCoach" && failure === "fast-hard") throw hard();
      const isSynthesis = input.maxTokens === 1_024;
      return {
        content: isSynthesis ? "Sentezlenmiş nihai yanıt" : chunks.join(""),
        provider: "fake",
        model: `fake-${role}`,
        latencyMs: 5,
        usage: { totalTokens: tokens },
      };
    },
    async generateTextStream(_input: unknown, onToken: (delta: string) => void) {
      if (failure === "all-unavailable") throw sideUnavailable();
      if (role === "fastCoach" && failure === "fast-hard") throw hard();
      for (const c of chunks) onToken(c);
      return { content: chunks.join(""), provider: "fake", model: `fake-${role}`, latencyMs: 5, usage: { totalTokens: tokens } };
    },
  });
  const fastCoach = streaming("fastCoach", ["Hızlı ", "koç ", "yanıtı"], 12);
  const deepReasoning = streaming("deepReasoning", ["Derin ", "koç ", "yanıtı"], 40);
  const critic = {
    provider: "fake",
    model: "fake-critic",
    async generateText() {
      return { content: "1. Önceliklendirme zayıf.", provider: "fake", model: "fake-critic", latencyMs: 7, usage: { totalTokens: 30 } };
    },
  };
  const vision = {
    provider: "fake",
    model: "fake-vision",
    async generateFromImage() {
      return { content: "Görseldeki soru paragraf sorusu.", provider: "fake", model: "fake-vision", latencyMs: 9, usage: { totalTokens: 90 } };
    },
  };
  const safety = {
    provider: "fake",
    model: "fake-safety",
    async classify() {
      return { userSafety: "safe" as const, responseSafety: "safe" as const, categories: [], provider: "fake", model: "fake-safety", latencyMs: 3 };
    },
  };
  const text = (role: string) => {
    if (role === "fastCoach") return fastCoach;
    if (role === "deepReasoning") return deepReasoning;
    if (role === "critic") return critic;
    throw new Error(`unexpected text role ${role}`);
  };
  return { text, vision, safety };
}

// ---------------------------------------------------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------------------------------------------------

let owners: OwnerStubServer;
let aiApi: AiAppInstance | null = null;
const SAVED_ENV = {
  base: process.env.AI_API_BASE_URL,
  secret: process.env.AI_SERVICE_SECRET,
  flag: process.env.AI_COACH_ORCHESTRATION_IN_AI_API,
};

function restoreEnv(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

beforeAll(async () => {
  owners = await startOwnerStubServer();
  owners.serve(FULL_OWNER_FIXTURES, ALL_OWNERS_UP);
});

afterAll(async () => {
  await owners.close();
  restoreEnv("AI_API_BASE_URL", SAVED_ENV.base);
  restoreEnv("AI_SERVICE_SECRET", SAVED_ENV.secret);
  restoreEnv("AI_COACH_ORCHESTRATION_IN_AI_API", SAVED_ENV.flag);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(W10_PARITY_INSTANT) });
  process.env.AI_SERVICE_SECRET = SECRET;
  vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue({ id: W10_PARITY_USER_ID, email: null } as never);
  vi.spyOn(rateLimit, "checkWriteRateLimit").mockResolvedValue({ allowed: true } as never);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await stopAiApi();
});

async function stopAiApi(): Promise<void> {
  if (aiApi) {
    const app = aiApi;
    aiApi = null;
    await app.close();
  }
}

/** Bearer verification is never used by the coach route (service auth only); a verifier that rejects everything. */
const REJECTING_VERIFIER: TokenVerifier = {
  async verifyToken() {
    return { valid: false, error: "no bearer in this test" };
  },
};

async function orNull<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/** Core side: owner clients, the Core DB "today" read and the AI persistence client over an in-memory AI repository. */
function stubCoreDependencies(failure: Failure) {
  const repo = new InMemoryAiPersistenceRepository();
  const fixtures = FULL_OWNER_FIXTURES;
  const spies = {
    progress: vi.spyOn(progressServiceClient, "systemGetAiContext").mockResolvedValue(fixtures.progress as never),
    exams: vi.spyOn(examsServiceClient, "systemGetAiContext").mockResolvedValue(fixtures.exams as never),
    planner: vi.spyOn(plannerServiceClient, "systemGetToday").mockResolvedValue(fixtures.planner as never),
    settings: vi.spyOn(settingsServiceClient, "systemGetSettings").mockResolvedValue(fixtures.settings as never),
    rls: vi.spyOn(rlsClient, "withRlsReadDb").mockImplementation((async (
      _userId: string,
      callback: (tx: { execute: () => Promise<unknown[]> }) => Promise<unknown>,
    ) => callback({ execute: async () => [{ today: W10_PARITY_TODAY }] })) as never),
  };
  vi.spyOn(aiServiceClient, "systemConsumeRateLimit").mockImplementation(((p: { userId: string; maxPerMinute: number; maxPerHour: number }) =>
    orNull(() => repo.checkAndConsumeRateLimit(p.userId, { maxPerMinute: p.maxPerMinute, maxPerHour: p.maxPerHour }))) as never);
  vi.spyOn(aiServiceClient, "systemGetThread").mockImplementation(((userId: string, threadId: string) =>
    orNull(() => repo.getThreadById(userId, threadId))) as never);
  vi.spyOn(aiServiceClient, "systemCreateThread").mockImplementation(((userId: string, title: string) =>
    orNull(() => repo.createThread(userId, title))) as never);
  vi.spyOn(aiServiceClient, "systemAppendThreadMessage").mockImplementation(((
    userId: string,
    threadId: string,
    p: { role: "user" | "assistant"; content: string },
  ) => (p.content.trim().length === 0 ? Promise.resolve(null) : orNull(() => repo.appendMessage(userId, threadId, p)))) as never);
  vi.spyOn(aiServiceClient, "systemGetThreadMessages").mockImplementation(((userId: string, threadId: string, opts: { limit?: number }) =>
    orNull(() => repo.listMessages(userId, threadId, opts))) as never);
  vi.spyOn(aiServiceClient, "systemRecordUsage").mockImplementation(((p: Parameters<InMemoryAiPersistenceRepository["recordUsage"]>[0]) =>
    orNull(() => repo.recordUsage(p))) as never);

  const family = providerFamily(failure, () => new AiProviderUnavailableError());
  vi.spyOn(providerFactory, "getTextGenerationProviderForRole").mockImplementation(((role: string) => family.text(role)) as never);
  vi.spyOn(providerFactory, "getVisionProvider").mockImplementation((() => family.vision) as never);
  vi.spyOn(providerFactory, "getSafetyProvider").mockImplementation((() => family.safety) as never);
  return { repo, spies };
}

/** ai-api side: A2's app with the coach route on, `owner` source against the stub owners, its own in-memory repository. */
async function startAiApi(failure: Failure): Promise<InMemoryAiPersistenceRepository> {
  await stopAiApi();
  const repo = new InMemoryAiPersistenceRepository();
  const family = providerFamily(failure, () => new AiApiProviderUnavailableError());
  const app = createAiApp({
    config: {
      serviceAuthCallersJson: JSON.stringify({ core: SECRET }),
      orchestration: validateAiOrchestrationConfig(
        loadOrchestrationConfig({
          AI_COACH_ORCHESTRATION_ENABLED: "true",
          AI_API_PROGRESS_BASE_URL: owners.baseUrl,
          AI_API_PROGRESS_SERVICE_SECRET: "progress-pair-secret",
          AI_API_EXAMS_BASE_URL: owners.baseUrl,
          AI_API_EXAMS_SERVICE_SECRET: "exams-pair-secret",
          AI_API_PLANNER_BASE_URL: owners.baseUrl,
          AI_API_PLANNER_SERVICE_SECRET: "planner-pair-secret",
          AI_API_SETTINGS_BASE_URL: owners.baseUrl,
          AI_API_SETTINGS_SERVICE_SECRET: "settings-pair-secret",
        }),
      ),
    },
    verifier: REJECTING_VERIFIER,
    repo,
    coachProviders: { text: (role) => family.text(role) as never, vision: () => family.vision as never, safety: () => family.safety as never },
    clock: () => new Date(W10_PARITY_INSTANT),
  });
  const { port } = await app.server.listen(0, "127.0.0.1");
  aiApi = app;
  process.env.AI_API_BASE_URL = `http://127.0.0.1:${port}`;
  return repo;
}

function post(body: unknown): Request {
  return new Request("http://localhost:3000/api/ai-coach/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function ask(body: Record<string, unknown>): Promise<Array<Record<string, unknown>>> {
  const res = await aiCoachAskPost(post(body));
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toBe("application/x-ndjson; charset=utf-8");
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l.length > 0)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

/** Replaces minted values (ids, timestamps) by their kind; keeps everything else verbatim. */
function shapeOf(events: Array<Record<string, unknown>>): unknown {
  const kind = (v: unknown): unknown => {
    if (typeof v === "string" && UUID_RE.test(v)) return v === W10_PARITY_USER_ID ? "<session-user>" : "<uuid>";
    if (typeof v === "string" && !Number.isNaN(Date.parse(v)) && /^\d{4}-\d{2}-\d{2}T/.test(v)) return "<iso-date>";
    if (Array.isArray(v)) return v.map(kind);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, kind(x)]));
    return v;
  };
  return events.map((e) => kind(e));
}

const PNG_DATA_URL = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString("base64")}`;

interface Scenario {
  readonly name: string;
  readonly steps: ReadonlyArray<{ message: string; imageDataUrl?: string; followUp?: boolean }>;
  readonly failure?: Failure;
  /** Non-vacuity check on the (shared) final browser events. */
  readonly check: (events: Array<Record<string, unknown>>) => void;
}

const SCENARIOS: Scenario[] = [
  {
    name: "fast route, streamed in three tokens",
    steps: [{ message: "Bugün ne çalışmalıyım?" }],
    check: (e) => {
      expect(e.map((x) => x.type)).toEqual(["token", "token", "token", "done"]);
      expect((e[3]!.message as { content: string }).content).toBe("Hızlı koç yanıtı");
      expect(e[3]!.usage).toEqual({ totalTokens: 12 });
    },
  },
  {
    name: "deep route",
    steps: [{ message: "Matematik performansımı detaylı analiz eder misin?" }],
    check: (e) => expect((e.at(-1)!.message as { content: string }).content).toBe("Derin koç yanıtı"),
  },
  {
    name: "deep_with_critic: one token with the synthesized answer, then done",
    steps: [{ message: "Son üç denememi, yanlışlarımı ve tekrar kuyruğumu analiz edip gelecek haftayı planla." }],
    check: (e) => {
      expect(e.map((x) => x.type)).toEqual(["token", "done"]);
      expect(e[0]).toEqual({ type: "token", text: "Sentezlenmiş nihai yanıt" });
    },
  },
  {
    name: "vision route (photo forwarded as `image`)",
    steps: [{ message: "Bu soruyu çözer misin?", imageDataUrl: PNG_DATA_URL }],
    check: (e) => expect(e[0]).toEqual({ type: "token", text: "Görseldeki soru paragraf sorusu." }),
  },
  {
    name: "a follow-up on the thread returned by the first done",
    steps: [{ message: "Bugün ne çalışmalıyım?" }, { message: "Peki yarın?", followUp: true }],
    check: (e) => expect(e.at(-1)!.type).toBe("done"),
  },
  {
    name: "a non-fallback provider failure → the generic error text, no done",
    steps: [{ message: "Bugün ne çalışmalıyım?" }],
    failure: "fast-hard",
    check: (e) => expect(e).toEqual([{ type: "error", message: GENERIC_ERROR }]),
  },
  {
    name: "primary and fallback unavailable → Core's safe provider-unavailable text",
    steps: [{ message: "Bugün ne çalışmalıyım?" }],
    failure: "all-unavailable",
    check: (e) => expect(e).toEqual([{ type: "error", message: new AiProviderUnavailableError().message }]),
  },
];

async function run(flagOn: boolean, scenario: Scenario) {
  if (flagOn) process.env.AI_COACH_ORCHESTRATION_IN_AI_API = "true";
  else delete process.env.AI_COACH_ORCHESTRATION_IN_AI_API;

  const failure = scenario.failure ?? "none";
  const core = stubCoreDependencies(failure);
  const aiRepo = await startAiApi(failure);
  const forward = vi.spyOn(aiServiceClient, "systemCoachAskStream");

  let events: Array<Record<string, unknown>> = [];
  let threadId: string | undefined;
  for (const step of scenario.steps) {
    const body: Record<string, unknown> = { message: step.message };
    if (step.imageDataUrl) body.imageDataUrl = step.imageDataUrl;
    if (step.followUp && threadId) body.threadId = threadId;
    events = await ask(body);
    const last = events.at(-1);
    if (last?.type === "done") threadId = last.threadId as string;
  }
  const forwards = forward.mock.calls.map((c) => c[0] as AiCoachAskRequest);
  await stopAiApi();
  return { events, core, aiRepo, forwards };
}

describe("W10-B · browser coach stream parity: Core orchestrator (flag off) vs Core → in-process ai-api (flag on)", () => {
  for (const scenario of SCENARIOS) {
    it(scenario.name, async () => {
      const off = await run(false, scenario);
      vi.restoreAllMocks();
      vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue({ id: W10_PARITY_USER_ID, email: null } as never);
      vi.spyOn(rateLimit, "checkWriteRateLimit").mockResolvedValue({ allowed: true } as never);
      const on = await run(true, scenario);

      // The same browser contract.
      expect(on.events.map((e) => e.type)).toEqual(off.events.map((e) => e.type));
      expect(shapeOf(on.events)).toEqual(shapeOf(off.events));
      expect(JSON.stringify(Object.keys(on.events.at(-1)!))).toBe(JSON.stringify(Object.keys(off.events.at(-1)!)));
      const lastOn = on.events.at(-1)!;
      if (lastOn.type === "done") {
        expect(Object.keys(lastOn.message as object)).toEqual(Object.keys(off.events.at(-1)!.message as object));
      }
      // Both streams are valid contract sequences.
      expect(isAiCoachAskStreamSequence(off.events)).toBe(true);
      expect(isAiCoachAskStreamSequence(on.events)).toBe(true);
      scenario.check(off.events);

      // Flag off: no forward; Core persisted. Flag on: one forward per ask as `core` for the session user, and Core's
      // owner clients / DB read / AI persistence were never touched (ai-api persisted instead).
      expect(off.forwards).toHaveLength(0);
      expect(on.forwards).toHaveLength(scenario.steps.length);
      for (const f of on.forwards) expect(f.userId).toBe(W10_PARITY_USER_ID);
      expect(on.core.spies.progress).not.toHaveBeenCalled();
      expect(on.core.spies.exams).not.toHaveBeenCalled();
      expect(on.core.spies.planner).not.toHaveBeenCalled();
      expect(on.core.spies.settings).not.toHaveBeenCalled();
      expect(on.core.spies.rls).not.toHaveBeenCalled();
      expect(on.core.repo.messages).toHaveLength(0);
      expect(on.core.repo.usageLogs).toHaveLength(0);
      expect(on.aiRepo.messages.map((m) => [m.role, m.content])).toEqual(off.core.repo.messages.map((m) => [m.role, m.content]));
      expect(on.aiRepo.usageLogs.length).toBe(off.core.repo.usageLogs.length);
    });
  }
});
