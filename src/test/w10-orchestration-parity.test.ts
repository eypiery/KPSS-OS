/**
 * W10-A1 — orchestration parity: Core's production coach path (the reference, D-W10-4) and ai-api's ported
 * orchestration behave identically (WAVE10 §4 W10-A1 tests).
 *
 *  (a) Core `buildAiCoachContext` / `buildFastAiCoachContext` (owner clients and `withRlsReadDb` mocked with the
 *      fixture DTOs) and ai-api's `owner` builder (real HTTP to stub owner servers serving the SAME fixtures) return
 *      deep-equal objects — with data, with an empty learner, and with every owner down.
 *  (b) identical prompt message arrays per router role: every provider of every route receives byte-identical
 *      `systemPrompt` / `messages` / `maxTokens` from both orchestrators; and the prompt builders agree directly.
 *  (c) the same routing decision for every input of Core's `router.test.ts` (extracted from that file).
 *  (d) the same critic / safety invocation sequence with fake providers, incl. a THROWING safety provider (both return
 *      the content: fail-open parity), the bounded fallbacks, and failure paths (no assistant row on either side).
 *
 * Pinned clock where the UTC and Istanbul dates agree (C8 cannot differ here by construction). Core's persistence
 * client is mocked over an in-memory AI repository reproducing the client's failure semantics; ai-api uses the same
 * repository class in-process, so both persist to equivalent stores.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  ALL_OWNERS_DOWN,
  ALL_OWNERS_UP,
  EMPTY_OWNER_FIXTURES,
  FULL_OWNER_FIXTURES,
  type OwnerAvailability,
  type OwnerFixtureSet,
  type OwnerStubServer,
  startOwnerStubServer,
  W10_PARITY_INSTANT,
  W10_PARITY_TODAY,
  W10_PARITY_USER_ID,
} from "./fixtures/w10/owner-fixtures";

// ---------------------------------------------------------------------------
// Core-side mocks (hoisted): owner clients, the Core DB "today" read, and the AI persistence client.
// ---------------------------------------------------------------------------

type CoreRepo = import("../../services/ai-api/src/domain/types.js").IAiPersistenceRepository;

const h = vi.hoisted(() => ({
  fixtures: null as unknown as OwnerFixtureSet,
  availability: null as unknown as Record<string, "up" | "down">,
  today: "",
  coreRepo: null as unknown as CoreRepo,
  dbReads: 0,
}));

vi.mock("@/db/rls-client", () => ({
  withRlsReadDb: vi.fn(async (_userId: string, callback: (tx: { execute: () => Promise<unknown[]> }) => Promise<unknown>) => {
    h.dbReads += 1;
    return callback({ execute: async () => [{ today: h.today }] });
  }),
}));

// Each mock reproduces its Core client's failure semantics when the owner is "down".
vi.mock("@/lib/api-edge/progress-client", () => ({
  progressServiceClient: {
    systemGetAiContext: vi.fn(async () => (h.availability.progress === "up" ? h.fixtures.progress : null)),
  },
}));
vi.mock("@/lib/api-edge/exams-client", () => ({
  examsServiceClient: {
    systemGetAiContext: vi.fn(async () => (h.availability.exams === "up" ? h.fixtures.exams : { recentExams: [] })),
  },
}));
vi.mock("@/lib/api-edge/planner-client", () => ({
  plannerServiceClient: {
    systemGetToday: vi.fn(async () => {
      if (h.availability.planner === "up") return h.fixtures.planner;
      throw new Error("Planner API 503");
    }),
  },
}));
vi.mock("@/lib/api-edge/settings-client", () => ({
  settingsServiceClient: {
    systemGetSettings: vi.fn(async () => (h.availability.settings === "up" ? h.fixtures.settings : null)),
  },
}));

async function orNull<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

vi.mock("@/lib/api-edge/ai-client", () => ({
  aiServiceClient: {
    systemConsumeRateLimit: (p: { userId: string; maxPerMinute: number; maxPerHour: number }) =>
      orNull(() => h.coreRepo.checkAndConsumeRateLimit(p.userId, { maxPerMinute: p.maxPerMinute, maxPerHour: p.maxPerHour })),
    systemGetThread: (userId: string, threadId: string) => orNull(() => h.coreRepo.getThreadById(userId, threadId)),
    systemCreateThread: (userId: string, title: string) => orNull(() => h.coreRepo.createThread(userId, title)),
    systemAppendThreadMessage: (userId: string, threadId: string, p: { role: "user" | "assistant"; content: string }) =>
      p.content.trim().length === 0 ? Promise.resolve(null) : orNull(() => h.coreRepo.appendMessage(userId, threadId, p)),
    systemGetThreadMessages: (userId: string, threadId: string, opts: { limit?: number }) =>
      orNull(() => h.coreRepo.listMessages(userId, threadId, opts)),
    systemRecordUsage: (p: Parameters<CoreRepo["recordUsage"]>[0]) => orNull(() => h.coreRepo.recordUsage(p)),
  },
}));

// Core modules (after the mocks).
import * as coreConfig from "@/application/ai/config";
import { buildAiCoachContext, buildFastAiCoachContext } from "@/application/ai/context";
import { askAiCoachCore } from "@/application/ai/coach";
import {
  buildCoachSystemPrompt as coreBuildCoachSystemPrompt,
  buildCriticReviewPrompt as coreBuildCriticReviewPrompt,
  buildFastCoachSystemPrompt as coreBuildFastCoachSystemPrompt,
  buildSynthesisPrompt as coreBuildSynthesisPrompt,
} from "@/application/ai/prompts";
import { routeAiCoachRequest as coreRoute } from "@/application/ai/router";
import { getModelCatalogEntry as coreCatalogEntry, listAiModelRoles as coreRoles } from "@/application/ai/models";
import { MAX_AI_IMAGE_BYTES, MAX_AI_MESSAGE_LENGTH, MAX_AI_THREAD_TITLE_LENGTH } from "@/application/input-limits";
import { AiProviderTimeoutError, AiProviderUnavailableError } from "@/application/ai/errors";

// ai-api modules.
import { InMemoryAiPersistenceRepository } from "../../services/ai-api/src/adapters/in-memory-ai-persistence-repository.js";
import { loadOrchestrationConfig, validateAiOrchestrationConfig } from "../../services/ai-api/src/config.js";
import { getModelCatalogEntry as aiCatalogEntry, listAiModelRoles as aiRoles } from "../../services/ai-api/src/domain/models.js";
import * as aiConfig from "../../services/ai-api/src/orchestration/coach-config.js";
import { createCoachService } from "../../services/ai-api/src/orchestration/coach-service.js";
import {
  buildOwnerAiCoachContext,
  buildOwnerFastAiCoachContext,
  createOwnerContextClients,
  createOwnerLearnerContextSource,
} from "../../services/ai-api/src/orchestration/context-builder.js";
import {
  buildCoachSystemPrompt as aiBuildCoachSystemPrompt,
  buildCriticReviewPrompt as aiBuildCriticReviewPrompt,
  buildFastCoachSystemPrompt as aiBuildFastCoachSystemPrompt,
  buildSynthesisPrompt as aiBuildSynthesisPrompt,
} from "../../services/ai-api/src/orchestration/prompts.js";
import { routeAiCoachRequest as aiRoute } from "../../services/ai-api/src/orchestration/router.js";

// ---------------------------------------------------------------------------
// Shared harness
// ---------------------------------------------------------------------------

let owners: OwnerStubServer;

beforeAll(async () => {
  owners = await startOwnerStubServer();
});

afterAll(async () => {
  await owners.close();
});

function serveFixtures(fixtures: OwnerFixtureSet, availability: OwnerAvailability): void {
  h.fixtures = fixtures;
  h.availability = availability;
  h.today = W10_PARITY_TODAY;
  owners.serve(fixtures, availability);
}

function aiOwnerClients() {
  return createOwnerContextClients(
    validateAiOrchestrationConfig(
      loadOrchestrationConfig({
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
  );
}

/** An in-memory AI repository whose messages get distinct increasing timestamps (deterministic history order). */
function tickingRepo(): InMemoryAiPersistenceRepository {
  const repo = new InMemoryAiPersistenceRepository();
  const append = repo.appendMessage.bind(repo);
  let tick = Date.parse(W10_PARITY_INSTANT);
  repo.appendMessage = (userId, threadId, data) => append(userId, threadId, { ...data, createdAt: new Date((tick += 1_000)) });
  return repo;
}

// ---------------------------------------------------------------------------
// (a) context parity
// ---------------------------------------------------------------------------

describe("W10-A1 parity (a): Core context builders vs ai-api owner builder", () => {
  const cases: Array<[string, OwnerFixtureSet, OwnerAvailability]> = [
    ["a learner with data", FULL_OWNER_FIXTURES, ALL_OWNERS_UP],
    ["an empty learner", EMPTY_OWNER_FIXTURES, ALL_OWNERS_UP],
    ["every owner down", FULL_OWNER_FIXTURES, ALL_OWNERS_DOWN],
    ["planner and exams down", FULL_OWNER_FIXTURES, { progress: "up", exams: "down", planner: "down", settings: "up" }],
    ["progress and settings down", FULL_OWNER_FIXTURES, { progress: "down", exams: "up", planner: "up", settings: "down" }],
  ];

  for (const [name, fixtures, availability] of cases) {
    it(`DEEP_CONTEXT is deep-equal: ${name}`, async () => {
      serveFixtures(fixtures, availability);
      const core = await buildAiCoachContext(W10_PARITY_USER_ID);
      const ai = await buildOwnerAiCoachContext(aiOwnerClients(), W10_PARITY_USER_ID, W10_PARITY_TODAY);
      expect(ai).toStrictEqual(core);
      expect(JSON.stringify(ai, null, 2)).toBe(JSON.stringify(core, null, 2));
    });

    it(`FAST_CONTEXT is deep-equal: ${name}`, async () => {
      serveFixtures(fixtures, availability);
      const core = await buildFastAiCoachContext(W10_PARITY_USER_ID);
      const ai = await buildOwnerFastAiCoachContext(aiOwnerClients(), W10_PARITY_USER_ID, W10_PARITY_TODAY);
      expect(ai).toStrictEqual(core);
      expect(JSON.stringify(ai, null, 2)).toBe(JSON.stringify(core, null, 2));
    });
  }

  it("the fixtures really exercise the mapping (non-vacuous): names resolved, limits applied, nets rounded", async () => {
    serveFixtures(FULL_OWNER_FIXTURES, ALL_OWNERS_UP);
    const ai = await buildOwnerAiCoachContext(aiOwnerClients(), W10_PARITY_USER_ID, W10_PARITY_TODAY);
    expect(ai.weakestTopics).toHaveLength(7);
    expect(ai.weakestTopics[0]).toEqual({ topicName: "Sözcükte Anlam", subjectName: "Türkçe", wrongCount: 21 });
    expect(ai.weakestTopics[1].subjectName).toBe("Ders");
    expect(ai.recentExams[0].totalNet).toBe(78.33);
    expect(ai.todayProgram.tasks.map((t) => t.subjectName)).toEqual(["Türkçe", "Matematik", undefined, undefined]);
    expect(ai.recentStudySummary.periodDays).toBe(14);
    const fast = await buildOwnerFastAiCoachContext(aiOwnerClients(), W10_PARITY_USER_ID, W10_PARITY_TODAY);
    expect(fast.priorityTopics).toHaveLength(3);
  });

  it("ai-api reads no Core DB: Core makes one app_today() read per build, ai-api none", async () => {
    serveFixtures(FULL_OWNER_FIXTURES, ALL_OWNERS_UP);
    h.dbReads = 0;
    await buildOwnerAiCoachContext(aiOwnerClients(), W10_PARITY_USER_ID, W10_PARITY_TODAY);
    expect(h.dbReads).toBe(0);
    await buildAiCoachContext(W10_PARITY_USER_ID);
    expect(h.dbReads).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// (b) + (d) end-to-end orchestration parity with recording fake providers
// ---------------------------------------------------------------------------

interface RecordedCall {
  readonly systemPrompt: string;
  readonly messages: unknown;
  readonly maxTokens?: number;
  readonly imageDataUrl?: string;
}

type FailureSpec = Partial<Record<"fastCoach" | "deepReasoning" | "critic" | "synthesis" | "vision" | "safety", () => Error>>;

interface ProviderScenario {
  readonly failures?: FailureSpec;
  readonly safetyVerdict?: "safe" | "unsafe" | "unknown";
}

/** One provider family (fresh call logs) with deterministic answers; identical behaviour on both sides. */
function providerFamily(scenario: ProviderScenario) {
  const calls: Record<string, RecordedCall[]> = { fastCoach: [], deepReasoning: [], critic: [], vision: [], safety: [] };
  let fastCalls = 0;

  function text(role: "fastCoach" | "deepReasoning" | "critic", answer: string) {
    return {
      provider: "fake",
      model: `fake-${role}`,
      async generateText(input: { systemPrompt: string; messages: unknown; maxTokens?: number }) {
        calls[role].push({ systemPrompt: input.systemPrompt, messages: input.messages, maxTokens: input.maxTokens });
        if (role === "fastCoach") {
          fastCalls += 1;
          const isSynthesis = input.maxTokens === 1_024;
          const failure = isSynthesis ? scenario.failures?.synthesis : scenario.failures?.fastCoach;
          if (failure) throw failure();
          return { content: isSynthesis ? "Sentezlenmiş nihai yanıt" : answer, provider: "fake", model: `fake-${role}`, latencyMs: 5, usage: { totalTokens: 11 + fastCalls } };
        }
        const failure = scenario.failures?.[role];
        if (failure) throw failure();
        return { content: answer, provider: "fake", model: `fake-${role}`, latencyMs: 7, usage: { totalTokens: 40 } };
      },
    };
  }

  const fastCoach = text("fastCoach", "Hızlı koç yanıtı");
  const deepReasoning = text("deepReasoning", "Derin koç yanıtı");
  const critic = text("critic", "1. Önceliklendirme zayıf.");
  const vision = {
    provider: "fake",
    model: "fake-vision",
    async generateFromImage(input: { systemPrompt: string; messages: unknown; imageDataUrl: string }) {
      calls.vision.push({ systemPrompt: input.systemPrompt, messages: input.messages, imageDataUrl: input.imageDataUrl });
      const failure = scenario.failures?.vision;
      if (failure) throw failure();
      return { content: "Görseldeki soru paragraf sorusu.", provider: "fake", model: "fake-vision", latencyMs: 9, usage: { totalTokens: 90 } };
    },
  };
  const safety = {
    provider: "fake",
    model: "fake-safety",
    async classify(input: { userText?: string; responseText?: string }) {
      calls.safety.push({ systemPrompt: input.userText ?? "", messages: input.responseText ?? "" });
      const failure = scenario.failures?.safety;
      if (failure) throw failure();
      return {
        userSafety: "safe" as const,
        responseSafety: scenario.safetyVerdict ?? ("safe" as const),
        categories: [],
        provider: "fake",
        model: "fake-safety",
        latencyMs: 3,
      };
    },
  };

  return { calls, fastCoach, deepReasoning, critic, vision, safety };
}

interface SideOutcome {
  readonly result: { content: string; usage?: { totalTokens?: number } } | { error: string };
  readonly tokens: string[];
  readonly calls: Record<string, RecordedCall[]>;
  readonly messages: Array<[string, string]>;
  readonly usage: Array<Record<string, unknown>>;
  readonly threads: number;
}

function usageOf(repo: InMemoryAiPersistenceRepository): Array<Record<string, unknown>> {
  return repo.usageLogs.map((u) => ({
    provider: u.provider,
    model: u.model,
    status: u.status,
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    totalTokens: u.totalTokens,
    errorMessage: u.errorMessage,
  }));
}

interface AskStep {
  readonly message: string;
  readonly imageDataUrl?: string;
  /** Continue the thread created by the previous step. */
  readonly followUp?: boolean;
}

async function runCore(steps: AskStep[], scenario: ProviderScenario): Promise<SideOutcome> {
  const repo = tickingRepo();
  h.coreRepo = repo;
  const family = providerFamily(scenario);
  const tokens: string[] = [];
  let result: SideOutcome["result"] = { error: "not run" };
  let threadId: string | undefined;
  for (const step of steps) {
    try {
      const r = await askAiCoachCore(
        W10_PARITY_USER_ID,
        { message: step.message, imageDataUrl: step.imageDataUrl, threadId: step.followUp ? threadId : undefined },
        undefined,
        {
          providers: { fastCoach: family.fastCoach, deepReasoning: family.deepReasoning, critic: family.critic },
          visionProvider: family.vision,
          safetyProvider: family.safety,
        },
        { onToken: (d) => tokens.push(d) },
      );
      threadId = r.threadId;
      result = { content: r.message.content, usage: r.usage };
    } catch (err) {
      result = { error: `${(err as Error).name}: ${(err as Error).message}` };
    }
  }
  return {
    result,
    tokens,
    calls: family.calls,
    messages: repo.messages.map((m) => [m.role, m.content]),
    usage: usageOf(repo),
    threads: repo.threads.length,
  };
}

async function runAi(steps: AskStep[], scenario: ProviderScenario): Promise<SideOutcome> {
  const repo = tickingRepo();
  const family = providerFamily(scenario);
  const service = createCoachService({
    repo,
    contextSource: createOwnerLearnerContextSource(aiOwnerClients()),
    providers: {
      text: (role) => {
        if (role === "fastCoach") return family.fastCoach;
        if (role === "deepReasoning") return family.deepReasoning;
        if (role === "critic") return family.critic;
        throw new Error(`unexpected text role ${role}`);
      },
      vision: () => family.vision,
      safety: () => family.safety,
    },
    clock: () => new Date(W10_PARITY_INSTANT),
  });
  const tokens: string[] = [];
  let result: SideOutcome["result"] = { error: "not run" };
  let threadId: string | undefined;
  for (const step of steps) {
    try {
      const r = await service.ask(
        W10_PARITY_USER_ID,
        { message: step.message, imageDataUrl: step.imageDataUrl, threadId: step.followUp ? threadId : undefined },
        { onToken: (d) => tokens.push(d) },
      );
      threadId = r.threadId;
      result = { content: r.message.content, usage: r.usage };
    } catch (err) {
      result = { error: `${(err as Error).name}: ${(err as Error).message}` };
    }
  }
  return {
    result,
    tokens,
    calls: family.calls,
    messages: repo.messages.map((m) => [m.role, m.content]),
    usage: usageOf(repo),
    threads: repo.threads.length,
  };
}

/** A minimal valid PNG (signature + IHDR start) as a data URL. */
const PNG_DATA_URL = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString("base64")}`;

const FAST = "Bugün ne çalışmalıyım?";
const DEEP = "Matematik performansımı detaylı analiz eder misin?";
const CRITIC = "Son üç denememi, yanlışlarımı ve tekrar kuyruğumu analiz edip gelecek haftayı planla.";

interface ParityCase {
  readonly name: string;
  readonly steps: AskStep[];
  readonly scenario?: ProviderScenario;
  readonly fixtures?: OwnerFixtureSet;
  readonly availability?: OwnerAvailability;
  /** Extra expectations on the (shared) outcome, proving the case is not vacuous. */
  readonly check: (outcome: SideOutcome) => void;
}

const unavailable = () => new AiProviderUnavailableError();
const timeout = () => new AiProviderTimeoutError();
const hardFailure = () => new Error("non-fallback provider failure");

const PARITY_CASES: ParityCase[] = [
  {
    name: "fast route (FAST_CONTEXT, compact prompt, streamed)",
    steps: [{ message: FAST }],
    check: (o) => {
      expect(o.calls.fastCoach).toHaveLength(1);
      expect(o.calls.fastCoach[0].systemPrompt).toContain('"todayQuestions": 64');
      expect(o.result).toEqual({ content: "Hızlı koç yanıtı", usage: { totalTokens: 12 } });
    },
  },
  {
    name: "deep route (DEEP_CONTEXT, full prompt)",
    steps: [{ message: DEEP }],
    check: (o) => {
      expect(o.calls.deepReasoning).toHaveLength(1);
      expect(o.calls.deepReasoning[0].systemPrompt).toContain('"periodDays": 14');
      expect(o.calls.fastCoach).toHaveLength(0);
    },
  },
  {
    name: "deep_with_critic: candidate → critic → synthesis → safety (safe)",
    steps: [{ message: CRITIC }],
    check: (o) => {
      expect(o.calls.deepReasoning).toHaveLength(1);
      expect(o.calls.critic).toHaveLength(1);
      expect(o.calls.fastCoach).toHaveLength(1);
      expect(o.calls.fastCoach[0].maxTokens).toBe(1_024);
      expect(o.calls.safety).toHaveLength(1);
      expect(o.result).toMatchObject({ content: "Sentezlenmiş nihai yanıt" });
      expect(o.usage.map((u) => u.model)).toEqual(["fake-deepReasoning", "fake-critic", "fake-fastCoach", "fake-safety"]);
    },
  },
  {
    name: "deep_with_critic with a THROWING safety provider: fail-open, the content is returned",
    steps: [{ message: CRITIC }],
    scenario: { failures: { safety: () => new Error("safety classifier unreachable") } },
    check: (o) => {
      expect(o.result).toMatchObject({ content: "Sentezlenmiş nihai yanıt" });
      expect(o.usage.at(-1)).toMatchObject({ model: "fake-safety", status: "provider_error" });
    },
  },
  {
    name: "deep_with_critic with an unsafe verdict: Core's fixed refusal",
    steps: [{ message: CRITIC }],
    scenario: { safetyVerdict: "unsafe" },
    check: (o) => expect((o.result as { content: string }).content).toMatch(/^Bu konuda şu anda net bir öneri paylaşamıyorum/),
  },
  {
    name: "deep_with_critic with an unknown verdict: Core's fixed refusal",
    steps: [{ message: CRITIC }],
    scenario: { safetyVerdict: "unknown" },
    check: (o) => expect((o.result as { content: string }).content).toMatch(/^Bu konuda şu anda net bir öneri paylaşamıyorum/),
  },
  {
    name: "deep_with_critic with a failing critic: the candidate is returned and still safety-gated",
    steps: [{ message: CRITIC }],
    scenario: { failures: { critic: unavailable } },
    check: (o) => {
      expect(o.result).toMatchObject({ content: "Derin koç yanıtı" });
      expect(o.calls.safety).toHaveLength(1);
    },
  },
  {
    name: "deep_with_critic with a failing synthesis: the candidate is returned",
    steps: [{ message: CRITIC }],
    scenario: { failures: { synthesis: timeout } },
    check: (o) => expect(o.result).toMatchObject({ content: "Derin koç yanıtı" }),
  },
  {
    name: "deep_with_critic with an unavailable Ultra: degraded fast fallback, no critic",
    steps: [{ message: CRITIC }],
    scenario: { failures: { deepReasoning: unavailable } },
    check: (o) => {
      expect((o.result as { content: string }).content).toMatch(/^_\(Not: Gelişmiş analiz modeline/);
      expect(o.calls.critic).toHaveLength(0);
    },
  },
  {
    name: "fast route with an unavailable fast model: one bounded fallback to deep (upgrade, no notice)",
    steps: [{ message: FAST }],
    scenario: { failures: { fastCoach: unavailable } },
    check: (o) => {
      expect(o.result).toMatchObject({ content: "Derin koç yanıtı" });
      expect(o.usage.map((u) => u.status)).toEqual(["provider_error", "success"]);
    },
  },
  {
    name: "deep route with a timing-out Ultra: degraded notice, timeout usage status",
    steps: [{ message: DEEP }],
    scenario: { failures: { deepReasoning: timeout } },
    check: (o) => expect(o.usage.map((u) => u.status)).toEqual(["timeout", "success"]),
  },
  {
    name: "a non-fallback provider failure: both reject, no assistant row, the failure recorded",
    steps: [{ message: FAST }],
    scenario: { failures: { fastCoach: hardFailure } },
    check: (o) => {
      expect(o.result).toEqual({ error: "Error: non-fallback provider failure" });
      expect(o.messages.map(([role]) => role)).toEqual(["user"]);
    },
  },
  {
    name: "both models unavailable: both reject after exactly two calls (Core records only the primary failure)",
    steps: [{ message: DEEP }],
    scenario: { failures: { deepReasoning: unavailable, fastCoach: unavailable } },
    check: (o) => {
      expect(o.result).toEqual({ error: "AiProviderUnavailableError: AI servisi şu anda yanıt vermiyor. Lütfen daha sonra tekrar dene." });
      expect(o.calls.deepReasoning).toHaveLength(1);
      expect(o.calls.fastCoach).toHaveLength(1);
      expect(o.usage.map((u) => [u.model, u.status])).toEqual([["fake-deepReasoning", "provider_error"]]);
      expect(o.messages.map(([role]) => role)).toEqual(["user"]);
    },
  },
  {
    name: "vision route (photo): FAST_CONTEXT prompt, the validated data URL",
    steps: [{ message: "Bu soruyu çözer misin?", imageDataUrl: PNG_DATA_URL }],
    check: (o) => {
      expect(o.calls.vision).toHaveLength(1);
      expect(o.calls.vision[0].imageDataUrl).toBe(PNG_DATA_URL);
    },
  },
  {
    name: "a follow-up in the same thread: the bounded history window",
    steps: [{ message: FAST }, { message: "Peki önce hangisinden başlayayım?", followUp: true }],
    check: (o) => {
      expect(o.threads).toBe(1);
      expect(o.calls.fastCoach[1].messages).toEqual([
        { role: "user", content: FAST },
        { role: "assistant", content: "Hızlı koç yanıtı" },
        { role: "user", content: "Peki önce hangisinden başlayayım?" },
      ]);
    },
  },
  {
    name: "every owner down: the degraded context reaches the prompt identically",
    steps: [{ message: DEEP }],
    availability: ALL_OWNERS_DOWN,
    check: (o) => expect(o.calls.deepReasoning[0].systemPrompt).toContain('"targetExamDate": null'),
  },
];

describe("W10-A1 parity (b)+(d): Core askAiCoachCore vs ai-api coach service", () => {
  beforeEach(() => {
    serveFixtures(FULL_OWNER_FIXTURES, ALL_OWNERS_UP);
  });

  for (const parityCase of PARITY_CASES) {
    it(parityCase.name, async () => {
      serveFixtures(parityCase.fixtures ?? FULL_OWNER_FIXTURES, parityCase.availability ?? ALL_OWNERS_UP);
      const scenario = parityCase.scenario ?? {};
      const core = await runCore(parityCase.steps, scenario);
      const ai = await runAi(parityCase.steps, scenario);

      // (b) identical prompt message arrays per role (systemPrompt, messages, maxTokens, image).
      expect(ai.calls).toStrictEqual(core.calls);
      // (d) identical invocation / usage sequence, persisted messages, result and streamed tokens.
      expect(ai.usage).toStrictEqual(core.usage);
      expect(ai.messages).toStrictEqual(core.messages);
      expect(ai.result).toStrictEqual(core.result);
      expect(ai.tokens).toStrictEqual(core.tokens);
      expect(ai.threads).toBe(core.threads);

      parityCase.check(ai);
    });
  }

  it("the prompt builders agree byte-for-byte (full, compact, critic, synthesis) and an empty snippet list inserts nothing", async () => {
    for (const [fixtures, availability] of [
      [FULL_OWNER_FIXTURES, ALL_OWNERS_UP],
      [EMPTY_OWNER_FIXTURES, ALL_OWNERS_UP],
      [FULL_OWNER_FIXTURES, ALL_OWNERS_DOWN],
    ] as const) {
      serveFixtures(fixtures, availability);
      const deep = await buildAiCoachContext(W10_PARITY_USER_ID);
      const fast = await buildFastAiCoachContext(W10_PARITY_USER_ID);
      expect(aiBuildCoachSystemPrompt(deep)).toBe(coreBuildCoachSystemPrompt(deep));
      expect(aiBuildCoachSystemPrompt(deep, [])).toBe(coreBuildCoachSystemPrompt(deep));
      expect(aiBuildCoachSystemPrompt(fast)).toBe(coreBuildCoachSystemPrompt(fast));
      expect(aiBuildFastCoachSystemPrompt(fast)).toBe(coreBuildFastCoachSystemPrompt(fast));
      expect(aiBuildFastCoachSystemPrompt(fast, [])).toBe(coreBuildFastCoachSystemPrompt(fast));
    }
    const params = { studentQuestion: "Soru?", candidateAnswer: "Aday", critique: "Eleştiri" };
    expect(aiBuildCriticReviewPrompt(params)).toBe(coreBuildCriticReviewPrompt(params));
    expect(aiBuildSynthesisPrompt(params)).toBe(coreBuildSynthesisPrompt(params));
  });
});

// ---------------------------------------------------------------------------
// (c) router parity over every input of Core's router.test.ts
// ---------------------------------------------------------------------------

function extractCoreRouterInputs(): Array<{ message: string; hasImage: boolean }> {
  const source = readFileSync(path.join(process.cwd(), "src/application/ai/__tests__/router.test.ts"), "utf-8");
  const inputs: Array<{ message: string; hasImage: boolean }> = [];
  const pattern = /routeAiCoachRequest\(\{\s*message:\s*("(?:[^"\\]|\\.)*"|longMessage),\s*hasImage:\s*(true|false)/g;
  for (const match of source.matchAll(pattern)) {
    const message = match[1] === "longMessage" ? "a".repeat(250) : (JSON.parse(match[1]) as string);
    inputs.push({ message, hasImage: match[2] === "true" });
  }
  return inputs;
}

describe("W10-A1 parity (c): router", () => {
  const inputs = extractCoreRouterInputs();

  it("extracts every routeAiCoachRequest call of Core's router.test.ts (non-vacuous)", () => {
    const callCount = (
      readFileSync(path.join(process.cwd(), "src/application/ai/__tests__/router.test.ts"), "utf-8").match(/routeAiCoachRequest\(\{/g) ?? []
    ).length;
    expect(callCount).toBeGreaterThanOrEqual(15);
    expect(inputs).toHaveLength(callCount);
  });

  it("returns the identical decision (route, roles, reason) for every Core router input", () => {
    for (const input of inputs) {
      expect(aiRoute(input), input.message).toStrictEqual(coreRoute(input));
    }
  });

  it("also agrees on extra edge inputs (casefolding, stems, length threshold)", () => {
    const extra = [
      "HAFTALIK PROGRAMIMI GÜNCELLE",
      "İSTATİSTİK performans",
      "a".repeat(220),
      "a".repeat(221),
      "Risk analizi yapar mısın?",
      "denemelerimi ve zayıf konularımı değerlendir",
      "",
    ];
    for (const message of extra) {
      for (const hasImage of [false, true]) {
        expect(aiRoute({ message, hasImage }), message).toStrictEqual(coreRoute({ message, hasImage }));
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Constants and catalog parity
// ---------------------------------------------------------------------------

describe("W10-A1 parity: limits and model catalog", () => {
  it("ai-api's coach limits equal Core's", () => {
    expect(aiConfig.KPSS_COACH_PROMPT_VERSION).toBe(coreConfig.KPSS_COACH_PROMPT_VERSION);
    expect(aiConfig.AI_COACH_DEFAULT_TEMPERATURE).toBe(coreConfig.AI_COACH_DEFAULT_TEMPERATURE);
    expect(aiConfig.AI_SYNTHESIS_MAX_OUTPUT_TOKENS).toBe(coreConfig.AI_SYNTHESIS_MAX_OUTPUT_TOKENS);
    expect(aiConfig.AI_RATE_LIMIT_PER_MINUTE).toBe(coreConfig.AI_RATE_LIMIT_PER_MINUTE);
    expect(aiConfig.AI_RATE_LIMIT_PER_HOUR).toBe(coreConfig.AI_RATE_LIMIT_PER_HOUR);
    expect(aiConfig.AI_COACH_FAST_HISTORY_MESSAGE_LIMIT).toBe(coreConfig.AI_COACH_FAST_HISTORY_MESSAGE_LIMIT);
    expect(aiConfig.AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT).toBe(coreConfig.AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT);
    expect(aiConfig.AI_COACH_CONTEXT_DAYS).toBe(coreConfig.AI_COACH_CONTEXT_DAYS);
    expect(aiConfig.AI_COACH_CONTEXT_MAX_EXAMS).toBe(coreConfig.AI_COACH_CONTEXT_MAX_EXAMS);
    expect(aiConfig.AI_COACH_CONTEXT_MAX_WEAK_TOPICS).toBe(coreConfig.AI_COACH_CONTEXT_MAX_WEAK_TOPICS);
    expect(aiConfig.AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS).toBe(coreConfig.AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS);
    expect(aiConfig.MAX_AI_MESSAGE_LENGTH).toBe(MAX_AI_MESSAGE_LENGTH);
    expect(aiConfig.MAX_AI_THREAD_TITLE_LENGTH).toBe(MAX_AI_THREAD_TITLE_LENGTH);
    expect(aiConfig.MAX_AI_IMAGE_BYTES).toBe(MAX_AI_IMAGE_BYTES);
  });

  it("ai-api's catalog equals Core's role by role (the text temperature is applied by the coach provider factory)", () => {
    expect(aiRoles()).toEqual(coreRoles());
    for (const role of coreRoles()) {
      const core = coreCatalogEntry(role);
      const ai = aiCatalogEntry(role);
      expect({ ...ai, defaultTemperature: undefined }, role).toEqual({ ...core, defaultTemperature: undefined });
    }
  });
});
