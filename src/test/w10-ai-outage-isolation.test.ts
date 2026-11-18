/**
 * W10-E (WAVE10_EXECUTION_BRIEF §4 "W10-E") — the AI outage-isolation REGRESSION guard (runtime half; the static half is
 * `w10-ai-import-fence.test.ts`).
 *
 * Setup: progress-, planner-, exams- and settings-api and content-api run IN PROCESS as their real HTTP apps, each with
 * the in-memory helpers its own suite uses (progress/planner/exams/settings in-memory repositories, planner's mock clock
 * and in-memory providers, content-api's baked generation) and `TestTokenVerifier` learners. An AI BLACKHOLE (accepts,
 * never answers, counts connections) is started first, and every AI variable a process could read points at it before any
 * app is built: `AI_API_BASE_URL` (Core's AI client, `src/lib/api-edge/ai-client.ts`), `NVIDIA_NIM_BASE_URL` (Core's NVIDIA
 * providers), `AI_DATABASE_URL` / `TEST_AI_DATABASE_URL` (ai-api persistence), with synthetic `AI_SERVICE_SECRET` /
 * `NVIDIA_NIM_API_KEY`. The fake-provider switches are turned OFF so a hidden AI dependency reaches out instead of
 * short-circuiting: Core's `isFakeMode()` (`src/lib/ai/provider-factory.ts`) reads `AI_PROVIDER === "fake"` OR
 * `NODE_ENV === "test"` (Vitest sets the latter), so `AI_PROVIDER` is set to the real provider and `NODE_ENV` to
 * `development` for this file; ai-api's `FAKE_AI_PROVIDER` is cleared. A test proves it at runtime: Core's provider factory
 * hands out the NVIDIA (not the fake) text, embedding, safety and vision providers, and the text provider holds the
 * blackhole base URL.
 *
 * Flows (each under its own deadline, `FLOW_DEADLINES_MS`):
 *   progress   study-session create · topic complete (the "complete" step) · SR review submit · wrong-answer create
 *   planner    today read · task status update
 *   exams      exam create · exam list
 *   settings   settings read
 *   content    public manifest · one public artifact (the first READY public entry of that manifest)
 * Each flow first runs once UNTIMED for a separate warm-up learner (absorbs the cold first call of a route), then TIMED
 * `TIMED_SAMPLES` times, once for each fixture learner (each has its own seeded state, so a write flow never repeats on the
 * same row). The flow's time is its FASTEST sample: a synchronous AI call against the blackhole never answers, so it delays
 * every sample and the fastest one still misses, while one scheduler or GC stall under the full-suite load cannot turn the
 * gate red. Every sample must still answer its normal 2xx body before `HANG_CAP_MS` (it is aborted there).
 * Pass: every flow's fastest sample is within its deadline, every sample is a normal 2xx body, and the blackhole records
 * ZERO connections over the whole run (warm-ups included).
 *
 * At the G0-R1 base this holds by construction (no owner has an AI client), so the value is that it BITES:
 * `support/w10-planted-ai-caller.ts` wraps a second settings app with a planted handler that calls the blackhole before
 * answering, and the SAME harness (same samples, same fastest-sample rule) must then report >= 1 connection AND a deadline
 * miss for that flow. The planted wrapper is
 * imported by this file only (pinned below).
 *
 * Not here (WAVE10 §4 W10-E): the "ai-api up with a throwing provider" repetition (dropped: no owner calls ai-api), and the
 * Core-side outage (Core ask -> `error`, owners unaffected), which is W10-X (e). Synthetic learners and credentials only.
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
// --- Progress ---
import { createProgressApp, type ProgressAppInstance } from "../../services/progress-api/src/app.js";
import { createInMemoryProgressRepositories } from "../../services/progress-api/src/adapters/in-memory-progress-repository.js";
// --- Planner ---
import { createPlannerApp, type PlannerAppInstance } from "../../services/planner-api/src/app.js";
import { InMemoryPlannerRepository } from "../../services/planner-api/src/adapters/in-memory-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../services/planner-api/src/adapters/providers.js";
import { MockPlannerClock } from "../../services/planner-api/src/domain/clock.js";
// --- Exams ---
import { createExamsApp, type ExamsAppInstance } from "../../services/exams-api/src/app.js";
import { InMemoryExamsRepository } from "../../services/exams-api/src/adapters/in-memory-exams-adapter.js";
// --- Settings ---
import { createSettingsApp, type SettingsAppInstance } from "../../services/settings-api/src/app.js";
import { InMemorySettingsRepository } from "../../services/settings-api/src/adapters/in-memory-settings-repository.js";
// --- Content ---
import { createContentApp, type ContentAppInstance } from "../../services/content-api/src/app.js";
// --- W10-E support ---
import { startBlackholeServer, type BlackholeServer } from "./support/w10-blackhole-server.js";
import { plantAiCaller } from "./support/w10-planted-ai-caller.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const THIS_FILE = "src/test/w10-ai-outage-isolation.test.ts";

// ---------------------------------------------------------------------------------------------------------------------
// Fixture (synthetic)
// ---------------------------------------------------------------------------------------------------------------------

interface Learner {
  readonly userId: string;
  readonly token: string;
  /** A due SR item seeded for this learner (set in `beforeAll`). */
  srItemId: string;
  /** The first task of this learner's program day 1 (set in `beforeAll`). */
  taskId: string;
}

/** Timed samples per flow: one per fixture learner. */
const TIMED_SAMPLES = 5;
/** A sample that has not answered by now is aborted (and fails its flow); far above any measured sample (max 110.6 ms). */
const HANG_CAP_MS = 1_500;

const newLearner = (n: number, role: string): Learner => ({
  userId: `10e0e000-0000-4000-8000-0000000000${n.toString(16).padStart(2, "0")}`,
  token: `w10-e-synthetic-${role}-token-${n}`,
  srItemId: "",
  taskId: "",
});
const LEARNERS: readonly Learner[] = Array.from({ length: TIMED_SAMPLES }, (_, i) => newLearner(0xe1 + i, "learner"));
const WARMUP: Learner = newLearner(0xe0, "warmup");

const PLANNER_TODAY = "2026-07-15";
const COMPLETED_TOPIC = "temel-kavramlar";
const REVIEW_TOPIC = "sayi-basamaklari";
const SUBJECT = "matematik";
const EXAM_SUBJECT_A = "10e0e000-0000-4000-8000-00000000a001";
const EXAM_SUBJECT_B = "10e0e000-0000-4000-8000-00000000a002";
const EXAM_NAME = "W10-E sentetik deneme";

/**
 * Per-flow deadlines (ms) = 2x the p99 of the MEASURED statistic (the fastest of `TIMED_SAMPLES` samples after one warm-up;
 * fresh apps and learners per repetition), rounded up to a 50 ms step. Re-measured 2026-11-18 UNDER LOAD on the shared
 * 20-core dev machine: 24 CPU-burner threads plus 4 calibration copies at once, 20 repetitions each (80 per flow). Worst
 * fastest-sample p99 of any flow: 50.2 ms (progress topic complete; the others 2.7–49.7 ms), so 2x p99 = 100.4 ms → 150 ms
 * for every flow. For scale, under the same load a SINGLE sample had p99 57.7–91.0 ms and max 110.6 ms, which is why the
 * earlier one-sample 50 ms deadline went red under the full suite. The lead records these values in WAVE10 §7.
 */
const FLOW_DEADLINES_MS = {
  "progress.study-session.create": 150,
  "progress.topic.complete": 150,
  "progress.sr-review.submit": 150,
  "progress.wrong-answer.create": 150,
  "planner.today.read": 150,
  "planner.task.update": 150,
  "exams.exam.create": 150,
  "exams.exam.list": 150,
  "settings.read": 150,
  "content.manifest.read": 150,
  "content.artifact.read": 150,
} as const satisfies Record<string, number>;
type FlowName = keyof typeof FLOW_DEADLINES_MS;

// ---------------------------------------------------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------------------------------------------------

type FlowRequest = (learner: Learner, signal: AbortSignal) => Promise<Response>;

interface SampleResult {
  readonly learner: Learner;
  readonly status: number;
  readonly text: string;
  /** Time until the status AND the full body arrived (or until the abort at `HANG_CAP_MS`). */
  readonly elapsedMs: number;
  /** No answer by `HANG_CAP_MS`; the request was aborted there. */
  readonly aborted: boolean;
}

interface FlowMeasurement {
  readonly samples: readonly SampleResult[];
  /** The flow's time: its fastest sample. */
  readonly fastestMs: number;
  readonly deadlineMissed: boolean;
}

/** Runs one request, aborting it at `HANG_CAP_MS`: the status AND the full body must arrive before it. */
async function runSample(learner: Learner, request: FlowRequest): Promise<SampleResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HANG_CAP_MS);
  const started = performance.now();
  try {
    const res = await request(learner, controller.signal);
    const text = await res.text();
    return { learner, status: res.status, text, elapsedMs: performance.now() - started, aborted: false };
  } catch (err) {
    if (controller.signal.aborted) {
      return { learner, status: 0, text: "", elapsedMs: performance.now() - started, aborted: true };
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** The harness: one sample per fixture learner, in sequence; the flow misses its deadline when its FASTEST sample does. */
async function measureFlow(deadlineMs: number, request: FlowRequest): Promise<FlowMeasurement> {
  if (!Number.isFinite(deadlineMs) || deadlineMs <= 0 || deadlineMs >= HANG_CAP_MS) throw new Error(`invalid deadline ${deadlineMs}`);
  const samples: SampleResult[] = [];
  for (const learner of LEARNERS) samples.push(await runSample(learner, request));
  const fastestMs = Math.min(...samples.map((s) => s.elapsedMs));
  return { samples, fastestMs, deadlineMissed: fastestMs > deadlineMs };
}

function authed(learner: Learner, method: "GET" | "POST", signal: AbortSignal, body?: unknown): RequestInit {
  return {
    method,
    signal,
    headers: {
      Authorization: `Bearer ${learner.token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

// ---------------------------------------------------------------------------------------------------------------------
// Apps
// ---------------------------------------------------------------------------------------------------------------------

let blackhole: BlackholeServer;
let progressApp: ProgressAppInstance;
let plannerApp: PlannerAppInstance;
let examsApp: ExamsAppInstance;
let settingsApp: SettingsAppInstance;
let contentApp: ContentAppInstance;
const base = { progress: "", planner: "", exams: "", settings: "", content: "" };
let verifier: TestTokenVerifier;

const baseOf = (port: number): string => `http://127.0.0.1:${port}`;

/** Every AI variable a process of this test could read, pointed at the blackhole (or made synthetic), fake switches off. */
function stubAiEnvironment(hole: BlackholeServer): void {
  // Core's fake switch (`src/lib/ai/provider-factory.ts` isFakeMode): AI_PROVIDER === "fake" || NODE_ENV === "test".
  // The owner apps get explicit configs, so NODE_ENV only reaches service-core's error logging (stack kept unless "production").
  vi.stubEnv("AI_PROVIDER", "nvidia_nim");
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("AI_API_BASE_URL", hole.url);
  vi.stubEnv("NVIDIA_NIM_BASE_URL", `${hole.url}/v1`);
  vi.stubEnv("AI_DATABASE_URL", `postgres://w10e:w10e@127.0.0.1:${hole.port}/ai`);
  vi.stubEnv("TEST_AI_DATABASE_URL", `postgres://w10e:w10e@127.0.0.1:${hole.port}/ai`);
  vi.stubEnv("AI_SERVICE_SECRET", "w10-e-synthetic-ai-service-secret");
  vi.stubEnv("NVIDIA_NIM_API_KEY", "w10-e-synthetic-nim-key");
  vi.stubEnv("FAKE_AI_PROVIDER", "");
}

function newSettingsApp(repo: InMemorySettingsRepository, name: string): SettingsAppInstance {
  return createSettingsApp({
    config: { port: 0, environment: "test", serviceName: name, settingsDatabaseUrl: undefined },
    verifier,
    repository: repo,
  });
}

beforeAll(async () => {
  blackhole = await startBlackholeServer();
  stubAiEnvironment(blackhole);

  verifier = new TestTokenVerifier();
  for (const learner of [...LEARNERS, WARMUP]) {
    verifier.registerMockToken(learner.token, { sub: learner.userId, email: `${learner.userId}@w10-e.kpss.test`, role: "authenticated" });
  }

  progressApp = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w10-e", databaseUrl: undefined },
    verifier,
    repositories: createInMemoryProgressRepositories(),
  });
  const plannerRepo = new InMemoryPlannerRepository();
  const curriculum = new CanonicalPlannerCurriculumProvider();
  plannerApp = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-w10-e", databaseUrl: undefined },
    verifier,
    repository: plannerRepo,
    clock: new MockPlannerClock(PLANNER_TODAY),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });
  examsApp = createExamsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-exams-w10-e", examsDatabaseUrl: undefined },
    verifier,
    repository: new InMemoryExamsRepository(),
  });
  const settingsRepo = new InMemorySettingsRepository();
  settingsApp = newSettingsApp(settingsRepo, "kpss-settings-w10-e");
  contentApp = createContentApp({ config: { port: 0, environment: "test", serviceName: "kpss-content-w10-e" } });

  const [p, pl, e, s, c] = await Promise.all([
    progressApp.server.listen(0, "127.0.0.1"),
    plannerApp.server.listen(0, "127.0.0.1"),
    examsApp.server.listen(0, "127.0.0.1"),
    settingsApp.server.listen(0, "127.0.0.1"),
    contentApp.server.listen(0, "127.0.0.1"),
  ]);
  base.progress = baseOf(p.port);
  base.planner = baseOf(pl.port);
  base.exams = baseOf(e.port);
  base.settings = baseOf(s.port);
  base.content = baseOf(c.port);

  // Fixture state the flows act on (not timed): a provisioned program, default settings and one due SR item per learner.
  const today = new Date().toISOString().slice(0, 10);
  for (const learner of [...LEARNERS, WARMUP]) {
    await plannerRepo.ensureProvisioned(learner.userId, PLANNER_TODAY, curriculum);
    const day1 = await plannerRepo.getProgramDay(learner.userId, 1);
    learner.taskId = day1?.tasks[0]?.id ?? "";
    await settingsRepo.createDefaultSettings(learner.userId, {});
    const srItem = await progressApp.repositories.sr.createSrItem(learner.userId, { refType: "konu", topicId: REVIEW_TOPIC, nextReviewDate: today });
    learner.srItemId = srItem.id;
  }
});

afterAll(async () => {
  await Promise.allSettled([progressApp?.close(), plannerApp?.close(), examsApp?.close(), settingsApp?.close(), contentApp?.close()]);
  await blackhole?.close();
  vi.unstubAllEnvs();
});

// ---------------------------------------------------------------------------------------------------------------------
// The flows
// ---------------------------------------------------------------------------------------------------------------------

/** Warm-up (untimed, separate learner) then the timed samples; returns every sample (each a normal 2xx answer). */
async function flow(name: FlowName, request: FlowRequest): Promise<readonly SampleResult[]> {
  const warm = await runSample(WARMUP, request);
  expect(warm.aborted, `${name} warm-up hung past ${HANG_CAP_MS} ms`).toBe(false);
  expect(warm.status, `${name} warm-up status`).toBeLessThan(300);

  const deadline = FLOW_DEADLINES_MS[name];
  const m = await measureFlow(deadline, request);
  const times = m.samples.map((s) => s.elapsedMs.toFixed(1)).join(", ");
  expect(m.deadlineMissed, `${name} missed its ${deadline} ms deadline (fastest of ${m.samples.length}: ${m.fastestMs.toFixed(1)} ms; all: ${times})`).toBe(false);
  for (const s of m.samples) {
    expect(s.aborted, `${name} sample for ${s.learner.userId} hung past ${HANG_CAP_MS} ms`).toBe(false);
    expect(s.status, `${name} status`).toBeGreaterThanOrEqual(200);
    expect(s.status, `${name} status`).toBeLessThan(300);
  }
  return m.samples;
}

const parsed = <T>(s: SampleResult): T => JSON.parse(s.text) as T;

describe("W10-E AI outage isolation: owner flows with every AI variable on a blackhole", () => {
  it("the blackhole is live and every AI variable points at it", () => {
    expect(process.env.AI_API_BASE_URL).toBe(blackhole.url);
    expect(process.env.NVIDIA_NIM_BASE_URL).toBe(`${blackhole.url}/v1`);
    expect(process.env.AI_DATABASE_URL).toContain(`127.0.0.1:${blackhole.port}`);
    expect(process.env.TEST_AI_DATABASE_URL).toContain(`127.0.0.1:${blackhole.port}`);
    expect(process.env.AI_PROVIDER).not.toBe("fake");
    expect(process.env.NODE_ENV).not.toBe("test");
    expect(blackhole.connections()).toBe(0);
  });

  it("Core's provider factory is out of fake mode: it builds the NVIDIA providers, pointed at the blackhole", async () => {
    const factory = await import("@/lib/ai/provider-factory");
    // Every Core provider class (fake and NVIDIA) carries a runtime `provider` tag; `AiProvider` itself does not type it.
    for (const provider of [factory.getAiProvider(), factory.getEmbeddingProvider(), factory.getSafetyProvider(), factory.getVisionProvider()]) {
      expect((provider as { provider?: unknown }).provider).toBe("nvidia_nim");
    }
    // `NvidiaNimProvider` resolves its base URL from NVIDIA_NIM_BASE_URL at construction (no network call is made here).
    expect((factory.getAiProvider() as unknown as { baseUrl: string }).baseUrl).toBe(`${blackhole.url}/v1`);
    expect(blackhole.connections()).toBe(0);
  });

  it("progress: study-session create", async () => {
    const samples = await flow("progress.study-session.create", (l, signal) =>
      fetch(`${base.progress}/v1/study-sessions`, authed(l, "POST", signal, { subjectId: SUBJECT, topicId: COMPLETED_TOPIC, questionCount: 10, correct: 7, wrong: 2, blank: 1 })),
    );
    for (const s of samples) {
      expect(parsed<{ summary: Record<string, number> }>(s).summary).toMatchObject({ questionCount: 10, correct: 7, wrong: 2, blank: 1 });
    }
  });

  it("progress: topic complete", async () => {
    const samples = await flow("progress.topic.complete", (l, signal) =>
      fetch(`${base.progress}/v1/progress/topics/${COMPLETED_TOPIC}/complete`, authed(l, "POST", signal)),
    );
    for (const s of samples) expect(parsed<{ topicId: string; isCompleted: boolean }>(s)).toMatchObject({ topicId: COMPLETED_TOPIC, isCompleted: true });
  });

  it("progress: SR review submit", async () => {
    const samples = await flow("progress.sr-review.submit", (l, signal) =>
      fetch(`${base.progress}/v1/reviews/submit`, authed(l, "POST", signal, { srItemId: l.srItemId, result: "hatirladim" })),
    );
    for (const s of samples) {
      const body = parsed<{ srItemId: string; statusAfter: string }>(s);
      expect(body.srItemId).toBe(s.learner.srItemId);
      expect(["aktif", "kalici"]).toContain(body.statusAfter);
    }
  });

  it("progress: wrong-answer create", async () => {
    const samples = await flow("progress.wrong-answer.create", (l, signal) =>
      fetch(
        `${base.progress}/v1/wrong-answers`,
        authed(l, "POST", signal, { subjectId: SUBJECT, topicId: COMPLETED_TOPIC, mistakeReason: "bilgi_eksikligi", correctReasoning: "Sentetik W10-E kaydı.", difficulty: "orta" }),
      ),
    );
    for (const s of samples) {
      const body = parsed<{ id: string }>(s);
      expect(typeof body.id).toBe("string");
      expect(body.id.length).toBeGreaterThan(0);
    }
  });

  it("planner: today read", async () => {
    const samples = await flow("planner.today.read", (l, signal) => fetch(`${base.planner}/v1/planner/today`, authed(l, "GET", signal)));
    for (const s of samples) {
      const body = parsed<{ todayDate: string; programDay: { dayNumber: number } | null }>(s);
      expect(body.todayDate).toBe(PLANNER_TODAY);
      expect(body.programDay?.dayNumber).toBe(1);
    }
  });

  it("planner: task status update", async () => {
    for (const l of LEARNERS) expect(l.taskId.length).toBeGreaterThan(0);
    const samples = await flow("planner.task.update", (l, signal) =>
      fetch(`${base.planner}/v1/planner/tasks/${l.taskId}/status`, authed(l, "POST", signal, { status: "tamamlandi" })),
    );
    for (const s of samples) expect(parsed<{ id: string; status: string }>(s)).toMatchObject({ id: s.learner.taskId, status: "tamamlandi" });
  });

  it("exams: exam create", async () => {
    const samples = await flow("exams.exam.create", (l, signal) =>
      fetch(
        `${base.exams}/v1/exams`,
        authed(l, "POST", signal, {
          date: "2026-08-27",
          name: EXAM_NAME,
          type: "genel_deneme",
          totalQuestions: 60,
          subjectResults: [
            { subjectId: EXAM_SUBJECT_A, correct: 25, wrong: 4, blank: 1 },
            { subjectId: EXAM_SUBJECT_B, correct: 20, wrong: 2, blank: 8 },
          ],
        }),
      ),
    );
    for (const s of samples) expect(typeof parsed<{ id: string }>(s).id).toBe("string");
  });

  it("exams: exam list", async () => {
    const samples = await flow("exams.exam.list", (l, signal) => fetch(`${base.exams}/v1/exams`, authed(l, "GET", signal)));
    for (const s of samples) {
      const body = parsed<{ items: Array<{ name: string }>; totalCount: number }>(s);
      expect(body.totalCount).toBe(1);
      expect(body.items.map((i) => i.name)).toEqual([EXAM_NAME]);
    }
  });

  it("settings: settings read", async () => {
    const samples = await flow("settings.read", (l, signal) => fetch(`${base.settings}/v1/settings`, authed(l, "GET", signal)));
    for (const s of samples) expect(parsed<{ userId: string }>(s).userId).toBe(s.learner.userId);
  });

  let firstPublicKey = "";

  it("content: public manifest", async () => {
    const samples = await flow("content.manifest.read", (_l, signal) => fetch(`${base.content}/v1/content/manifest`, { signal }));
    type Manifest = { generationId: string; entries: Array<{ visibility: string; status: string; artifactKey: string | null }> };
    const body = parsed<Manifest>(samples[0]);
    expect(typeof body.generationId).toBe("string");
    expect(body.entries.length).toBeGreaterThan(0);
    for (const entry of body.entries) expect(entry).toMatchObject({ visibility: "public", status: "READY" });
    for (const s of samples) expect(s.text).toBe(samples[0].text);
    firstPublicKey = body.entries[0].artifactKey ?? "";
    expect(firstPublicKey.length).toBeGreaterThan(0);
  });

  it("content: one public artifact", async () => {
    expect(firstPublicKey.length).toBeGreaterThan(0);
    const samples = await flow("content.artifact.read", (_l, signal) => fetch(`${base.content}/v1/content/artifacts/${firstPublicKey}`, { signal }));
    for (const s of samples) expect(sha256(s.text)).toBe(firstPublicKey);
  });

  it("the blackhole recorded ZERO connections across every flow (warm-ups included)", () => {
    expect(blackhole.connections()).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Bite: a planted AI dependency is caught by BOTH detectors of the same harness
// ---------------------------------------------------------------------------------------------------------------------

describe("W10-E AI outage isolation: bite (planted AI caller)", () => {
  it("a settings app wrapped with a planted AI call shows >= 1 blackhole connection AND a deadline miss", async () => {
    const repo = new InMemorySettingsRepository();
    for (const learner of LEARNERS) await repo.createDefaultSettings(learner.userId, {});
    const planted = newSettingsApp(repo, "kpss-settings-w10-e-planted");
    const deadline = FLOW_DEADLINES_MS["settings.read"];
    // The planted AI call outlives the hang cap, so every sample hangs until the harness aborts it.
    const caller = plantAiCaller(planted.server, { aiCallTimeoutMs: HANG_CAP_MS * 2 });
    const { port } = await planted.server.listen(0, "127.0.0.1");
    blackhole.resetConnections();
    try {
      const m = await measureFlow(deadline, (l, signal) => fetch(`${baseOf(port)}/v1/settings`, authed(l, "GET", signal)));
      expect(m.deadlineMissed).toBe(true);
      expect(m.fastestMs).toBeGreaterThan(deadline);
      expect(caller.attempts()).toBeGreaterThanOrEqual(1);
      expect(blackhole.connections()).toBeGreaterThanOrEqual(1);
    } finally {
      await caller.settled();
      await planted.close();
    }
  });

  it("the planted AI caller is imported by this test file only", () => {
    const importers: string[] = [];
    const specifier = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'][^"'\n]*w10-planted-ai-caller(?:\.[cm]?[jt]s)?["']/;
    const skipped = new Set(["node_modules", "dist", "build", ".next", "coverage", ".git", "graphify-out", "target"]);
    const walk = (rel: string): void => {
      let names: string[];
      try {
        names = readdirSync(path.join(REPO_ROOT, rel));
      } catch {
        return;
      }
      for (const name of names) {
        if (skipped.has(name)) continue;
        const childRel = `${rel}/${name}`;
        const abs = path.join(REPO_ROOT, childRel);
        const st = statSync(abs);
        if (st.isDirectory()) walk(childRel);
        else if (/\.[cm]?[jt]sx?$/.test(name) && specifier.test(readFileSync(abs, "utf8"))) importers.push(childRel);
      }
    };
    for (const root of ["src", "services", "packages", "scripts", "e2e"]) walk(root);
    expect(importers.sort()).toEqual([THIS_FILE]);
  });
});
