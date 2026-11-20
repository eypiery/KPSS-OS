/**
 * W10-A2 — the `projection` learner-context source (WAVE10 §4 W10-A2 item 3 / tests; D-W10-2, D-W10-3, D-W10-15).
 *
 * Real HTTP stub owners with a request recorder (read-api, progress, settings, AND exams + planner, which must stay at
 * zero requests). The read-model answers are W10-C's conformance goldens, so the source is proven on contract-valid
 * bodies only.
 *
 *  - deep reads exactly read-api + progress + settings; fast reads exactly read-api + progress; never exams or planner;
 *    every request carries caller `ai-api` and the destination's own pair credential, and nothing else of the learner
 *    beyond `userId` (plus progress's explicit Istanbul `today`);
 *  - a usable `ready` answer feeds the read-model fields; the exam line is D-W10-15's (type, date, net, no duration);
 *  - `warming`, no answer, an invalid body or another day → each field falls back on its own (recorded): study fields
 *    and the due count to progress, the program and the exams to Core's unavailable-owner degrade value;
 *  - a ready answer that left `todayActivity` / `studySummary` out of v1 falls back for exactly those fields;
 *  - wired end to end: the coach route in projection mode reaches read-api, progress and settings only.
 */

import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AI_COACH_ASK_ROUTE_PATH, AI_LEARNER_CONTEXT_ROUTE_PATH, type ProgressAiContextDto } from "@kpss/contracts";

import { InMemoryAiPersistenceRepository } from "../adapters/in-memory-ai-persistence-repository.js";
import { createAiApp } from "../app.js";
import { loadOrchestrationConfig, type AiOrchestrationConfig } from "../config.js";
import { createProjectionLearnerContextSource, usableReadModel } from "../orchestration/context-source-projection.js";
import type { AiCoachContext, FastAiCoachContext } from "../orchestration/types.js";
import { FakeClassifySafetyProvider } from "../providers/fake-capability-providers.js";
import { FakeAiProvider, FakeMultimodalProvider } from "../providers/fake-ai-provider.js";
import { createProjectionContextClients } from "../sources/read-api-ai-context-client.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(
  readFileSync(path.resolve(HERE, "../../../../contracts/conformance/read-api.get-ai-learner-context.v1.golden.json"), "utf8"),
) as { validResponses: Array<{ name: string; response: Record<string, unknown> }> };
const golden = (name: string): Record<string, unknown> => {
  const found = GOLDEN.validResponses.find((v) => v.name === name);
  if (!found) throw new Error(`missing golden ${name}`);
  return structuredClone(found.response);
};

const TODAY = "2026-03-10";
const USER = "b5b5b5b5-0000-4000-8000-000000000001";

const PROGRESS_DTO: ProgressAiContextDto = {
  todayQuestions: 7,
  todayStudyMinutes: 9,
  dueReviewsCount: 11,
  priorityTopics: [{ topicId: "unknown-topic-a", wrongCount: 3 }],
  weakTopics: [{ topicId: "unknown-topic-b", wrongCount: 5 }],
  srBacklogCount: 2,
  waBacklogCount: 6,
  studySummary: { totalQuestions: 100, correctCount: 60, wrongCount: 30, blankCount: 10, totalStudyMinutes: 120 },
} as ProgressAiContextDto;

type Owner = "readApi" | "progress" | "settings" | "exams" | "planner";
type Recorded = { method: string; path: string; query: Record<string, string>; caller?: string; credential?: string };

const CREDENTIALS: Record<Owner, string> = {
  readApi: "w10a2-ai-to-read-api",
  progress: "w10a2-ai-to-progress",
  settings: "w10a2-ai-to-settings",
  exams: "w10a2-ai-to-exams",
  planner: "w10a2-ai-to-planner",
};

const recorded: Record<Owner, Recorded[]> = { readApi: [], progress: [], settings: [], exams: [], planner: [] };
const servers: Record<Owner, Server> = {} as Record<Owner, Server>;
const urls: Record<Owner, string> = {} as Record<Owner, string>;
let readApiReply: { status: number; body: unknown } = { status: 200, body: golden("ready-full") };

function handler(owner: Owner) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://stub");
    recorded[owner].push({
      method: req.method ?? "",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      caller: req.headers["x-service-caller"] as string | undefined,
      credential: req.headers["x-service-auth"] as string | undefined,
    });
    let status = 200;
    let body: unknown = {};
    if (owner === "readApi") ({ status, body } = readApiReply);
    if (owner === "progress") body = PROGRESS_DTO;
    if (owner === "settings") body = { userId: USER, examDate: "2026-07-12" };
    res.writeHead(status, { "content-type": "application/json" });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };
}

beforeAll(async () => {
  for (const owner of Object.keys(recorded) as Owner[]) {
    const server = createServer(handler(owner));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    servers[owner] = server;
    urls[owner] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
});

afterAll(async () => {
  for (const server of Object.values(servers)) await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  for (const list of Object.values(recorded)) list.length = 0;
  readApiReply = { status: 200, body: golden("ready-full") };
});

function orchestration(coach = false): AiOrchestrationConfig {
  return loadOrchestrationConfig({
    ...(coach ? { AI_COACH_ORCHESTRATION_ENABLED: "true" } : {}),
    AI_CONTEXT_SOURCE: "projection",
    AI_API_READ_API_BASE_URL: urls.readApi,
    AI_API_READ_API_SERVICE_SECRET: CREDENTIALS.readApi,
    AI_API_PROGRESS_BASE_URL: urls.progress,
    AI_API_PROGRESS_SERVICE_SECRET: CREDENTIALS.progress,
    AI_API_SETTINGS_BASE_URL: urls.settings,
    AI_API_SETTINGS_SERVICE_SECRET: CREDENTIALS.settings,
    // exams + planner are configured too, so a stray call would be REACHABLE and recorded — the zero counts below bite.
    AI_API_EXAMS_BASE_URL: urls.exams,
    AI_API_EXAMS_SERVICE_SECRET: CREDENTIALS.exams,
    AI_API_PLANNER_BASE_URL: urls.planner,
    AI_API_PLANNER_SERVICE_SECRET: CREDENTIALS.planner,
  });
}

const source = () => createProjectionLearnerContextSource(createProjectionContextClients(orchestration()));

async function deep(): Promise<AiCoachContext> {
  const loaded = await source().load(USER, TODAY, "deep");
  if (loaded.profile !== "deep") throw new Error("expected deep");
  return loaded.context;
}

async function fast(): Promise<FastAiCoachContext> {
  const loaded = await source().load(USER, TODAY, "fast");
  if (loaded.profile !== "fast") throw new Error("expected fast");
  return loaded.context;
}

function counts(): Record<Owner, number> {
  return Object.fromEntries((Object.keys(recorded) as Owner[]).map((o) => [o, recorded[o].length])) as Record<Owner, number>;
}

describe("W10-A2 projection source — outbound set (request recorder)", () => {
  it("deep reads exactly read-api, progress and settings — never exams or planner", async () => {
    await deep();
    expect(counts()).toEqual({ readApi: 1, progress: 1, settings: 1, exams: 0, planner: 0 });
    expect(recorded.readApi[0]).toMatchObject({ method: "GET", path: AI_LEARNER_CONTEXT_ROUTE_PATH, query: { userId: USER } });
    expect(recorded.progress[0]).toMatchObject({ method: "GET", path: "/v1/internal/progress/ai-context", query: { userId: USER, today: TODAY } });
    expect(recorded.settings[0]).toMatchObject({ method: "GET", path: "/v1/internal/settings/user", query: { userId: USER } });
    for (const owner of ["readApi", "progress", "settings"] as const) {
      expect(recorded[owner][0]!.caller).toBe("ai-api");
      expect(recorded[owner][0]!.credential).toBe(CREDENTIALS[owner]);
    }
  });

  it("fast reads exactly read-api and progress", async () => {
    await fast();
    expect(counts()).toEqual({ readApi: 1, progress: 1, settings: 0, exams: 0, planner: 0 });
  });
});

describe("W10-A2 projection source — field mapping", () => {
  it("a ready answer feeds the read-model fields; the Learning fields and the exam date stay on their owner Queries", async () => {
    const ctx = await deep();
    expect(ctx.snapshotDate).toBe(TODAY);
    expect(ctx.targetExamDate).toBe("2026-07-12");
    expect(ctx.examCountdownDays).toBe(124);
    expect(ctx.recentStudySummary).toEqual({
      periodDays: 14,
      totalQuestions: 420,
      correctCount: 300,
      wrongCount: 90,
      blankCount: 30,
      totalStudyMinutes: 610,
      successRatePercentage: 71,
    });
    expect(ctx.studyStreakDays).toBe(5);
    expect(ctx.spacedRepetitionBacklog).toEqual({ totalDueCount: 4, dueItemsPreview: [] });
    expect(ctx.wrongAnswersBacklog).toEqual({ unresolvedCount: 6, recentReasons: [] });
    expect(ctx.weakestTopics).toEqual([{ topicName: "unknown-topic-b", subjectName: "Ders", wrongCount: 5 }]);
    expect(ctx.subjectPerformance).toEqual([]);
    // D-W10-15: type as the name, date, net; no duration.
    expect(ctx.recentExams).toEqual([
      { examName: "genel_deneme", date: "2026-03-08", totalNet: 78.25, durationMinutes: null },
      { examName: "gy_brans", date: "2026-03-01", totalNet: -1.5, durationMinutes: null },
    ]);
    expect(ctx.todayProgram.dayNumber).toBe(12);
    expect(ctx.todayProgram.isRestDay).toBe(false);
    expect(ctx.todayProgram.tasks.map((t) => [t.title, t.isCompleted])).toEqual([
      ["Paragraf soruları", true],
      ["Tarih tekrar", false],
    ]);
    expect(ctx.todayProgram.tasks[0]!.subjectName).toBeTruthy();
    expect(ctx.todayProgram.tasks[1]!.subjectName).toBeUndefined();

    const f = await fast();
    expect(f).toMatchObject({ snapshotDate: TODAY, todayQuestions: 40, todayStudyMinutes: 55, dueReviewsCount: 4 });
    expect(f.priorityTopics).toEqual([{ topicName: "unknown-topic-a", subjectName: "Ders" }]);
    expect(f.todayTasks).toHaveLength(2);
  });

  const FALLBACK_DEEP = {
    recentStudySummary: { periodDays: 14, totalQuestions: 100, correctCount: 60, wrongCount: 30, blankCount: 10, totalStudyMinutes: 120, successRatePercentage: 60 },
    spacedRepetitionBacklog: { totalDueCount: 11, dueItemsPreview: [] },
    recentExams: [],
    todayProgram: { dayNumber: null, isRestDay: false, tasks: [] },
  };

  it.each([
    ["warming (unresolved scope)", { status: 200, body: golden("warming-preparation-unresolved") }],
    ["warming (a warming source)", { status: 200, body: golden("warming-source-warming") }],
    ["read-api 500", { status: 500, body: { error: "x" } }],
    ["read-api 404 (fenced)", { status: 404, body: { error: "x" } }],
    ["a contract-invalid body", { status: 200, body: { ...golden("ready-full"), extra: 1 } }],
    ["a malformed body", { status: 200, body: "{not json" }],
    ["a ready answer for another day", { status: 200, body: { ...golden("ready-full"), today: "2026-03-09" } }],
  ])("%s → per-field owner fallback; exams and planner still never called", async (_label, reply) => {
    readApiReply = reply;
    const ctx = await deep();
    expect(ctx).toMatchObject(FALLBACK_DEEP);
    expect(ctx.wrongAnswersBacklog.unresolvedCount).toBe(6);
    expect(ctx.targetExamDate).toBe("2026-07-12");
    const f = await fast();
    expect(f).toMatchObject({ todayQuestions: 7, todayStudyMinutes: 9, dueReviewsCount: 11, todayTasks: [] });
    expect(counts().exams).toBe(0);
    expect(counts().planner).toBe(0);
  });

  it("a ready answer without todayActivity / studySummary falls back for exactly those two fields", async () => {
    readApiReply = { status: 200, body: golden("ready-without-the-optional-study-fields") };
    const ctx = await deep();
    expect(ctx.recentStudySummary.totalQuestions).toBe(100);
    expect(ctx.spacedRepetitionBacklog.totalDueCount).toBe(4);
    expect(ctx.todayProgram.dayNumber).toBe(12);
    expect(ctx.recentExams).toHaveLength(2);
    const f = await fast();
    expect(f).toMatchObject({ todayQuestions: 7, todayStudyMinutes: 9, dueReviewsCount: 4 });
  });

  it("usableReadModel accepts only a ready answer for the asked day", () => {
    expect(usableReadModel(null, TODAY)).toBeNull();
    expect(usableReadModel(golden("warming-source-warming") as never, TODAY)).toBeNull();
    expect(usableReadModel(golden("ready-full") as never, "2026-03-11")).toBeNull();
    expect(usableReadModel(golden("ready-full") as never, TODAY)).not.toBeNull();
  });
});

describe("W10-A2 projection source — wired through the coach route", () => {
  it("AI_CONTEXT_SOURCE=projection: one ask reaches read-api and progress only (fast profile), never exams or planner", async () => {
    const coreSecret = "w10a2-core-to-ai-projection";
    const safety = new FakeClassifySafetyProvider();
    const app = createAiApp({
      config: { port: 0, environment: "test", fakeAiEnabled: true, serviceAuthCallersJson: JSON.stringify({ core: coreSecret }), orchestration: orchestration(true) },
      repo: new InMemoryAiPersistenceRepository(),
      coachProviders: { text: () => new FakeAiProvider({ latencyMs: 0 }), vision: () => new FakeMultimodalProvider(), safety: () => safety },
      clock: () => new Date(`${TODAY}T09:00:00Z`),
    });
    try {
      const { port } = await app.server.listen(0);
      const res = await fetch(`http://127.0.0.1:${port}${AI_COACH_ASK_ROUTE_PATH}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-service-caller": "core", "x-service-auth": coreSecret },
        body: JSON.stringify({ userId: USER, message: "Bugün ne çalışmalıyım?" }),
      });
      const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as { type: string });
      expect(lines[lines.length - 1]!.type).toBe("done");
      expect(counts()).toEqual({ readApi: 1, progress: 1, settings: 0, exams: 0, planner: 0 });
    } finally {
      await app.close();
    }
  });
});
