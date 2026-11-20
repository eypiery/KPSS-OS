/**
 * @fileoverview W10-B (WAVE10_EXECUTION_BRIEF §4 "W10-B") — Core → ai-api coach forwarding behind
 * `AI_COACH_ORCHESTRATION_IN_AI_API`.
 *
 * A local HTTP server stands in for ai-api's `POST /v1/internal/ai/coach/ask` and records every request.
 *  - Flag off (default): today's path — `askAiCoachCore` runs, 0 forwards.
 *  - Flag on: exactly one forward (caller `core`, the session `userId`, body only `userId`/`threadId`/`message`/`image`,
 *    even when the browser body carries another `userId`), 0 calls to the progress / exams / planner / settings clients,
 *    to `withRlsReadDb`, to `askAiCoachCore` and to Core's AI rate-limit / usage / thread persistence; the ai-api NDJSON
 *    maps one-to-one onto the browser stream.
 *  - ai-api down / timing out / misbehaving → the existing `error` event and no `systemAppendThreadMessage`.
 * No DB, no real provider.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as serverAuth from "@/lib/supabase/server";
import * as rateLimit from "@/lib/rate-limit";
import * as coach from "@/application/ai/coach";
import * as rlsClient from "@/db/rls-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import {
  AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS,
  AiServiceClient,
  aiServiceClient,
  askAiCoachViaAiApi,
  isCoachOrchestrationInAiApiEnabled,
} from "@/lib/api-edge/ai-client";
import { AI_COACH_ASK_ROUTE_PATH, type AiCoachAskStreamEvent } from "@kpss/contracts";
import { resolveTimeoutMs as coreResolveTimeoutMs } from "@/application/ai/models";
import { resolveTimeoutMs as aiApiResolveTimeoutMs } from "../../../../../../services/ai-api/src/domain/models.js";
import { POST as aiCoachAskPost } from "../route";
import { askAiCoach } from "@/actions/ai-coach";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const ATTACKER_ID = "99999999-9999-4999-8999-999999999999";
const THREAD_ID = "22222222-2222-4222-8222-222222222222";
const MESSAGE_ID = "33333333-3333-4333-8333-333333333333";
const SECRET = "w10-b-test-core-to-ai-secret";
const CREATED_AT = "2026-11-18T09:00:00.000Z";
const GENERIC_ERROR = "AI koç yanıt veremedi.";
const RATE_LIMITED_TEXT = "Çok hızlı istek gönderiyorsun. Biraz sonra tekrar dene.";

interface RecordedRequest {
  method: string;
  url: string;
  headers: IncomingMessage["headers"];
  body: string;
}

type Responder = (req: IncomingMessage, res: ServerResponse) => void;

let server: Server;
let baseUrl: string;
let deadUrl: string;
let recorded: RecordedRequest[] = [];
let responder: Responder;

function doneEvent(content: string, usage?: { totalTokens?: number }): AiCoachAskStreamEvent {
  return {
    type: "done",
    threadId: THREAD_ID,
    message: { id: MESSAGE_ID, threadId: THREAD_ID, userId: SESSION_ID, role: "assistant", content, createdAt: CREATED_AT },
    ...(usage ? { usage } : {}),
  };
}

function ndjson(events: readonly unknown[]): Responder {
  return (_req, res) => {
    res.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8" });
    for (const e of events) res.write(`${JSON.stringify(e)}\n`);
    res.end();
  };
}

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
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      recorded.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
      responder(req, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // A port that was free a moment ago and is closed now: "ai-api down".
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  deadUrl = `http://127.0.0.1:${(probe.address() as AddressInfo).port}`;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
});

afterAll(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  restoreEnv("AI_API_BASE_URL", SAVED_ENV.base);
  restoreEnv("AI_SERVICE_SECRET", SAVED_ENV.secret);
  restoreEnv("AI_COACH_ORCHESTRATION_IN_AI_API", SAVED_ENV.flag);
});

let spies: {
  core: ReturnType<typeof vi.spyOn>;
  progress: ReturnType<typeof vi.spyOn>;
  exams: ReturnType<typeof vi.spyOn>;
  planner: ReturnType<typeof vi.spyOn>;
  settings: ReturnType<typeof vi.spyOn>;
  rls: ReturnType<typeof vi.spyOn>;
  append: ReturnType<typeof vi.spyOn>;
  createThread: ReturnType<typeof vi.spyOn>;
  getThread: ReturnType<typeof vi.spyOn>;
  getMessages: ReturnType<typeof vi.spyOn>;
  consumeRateLimit: ReturnType<typeof vi.spyOn>;
  recordUsage: ReturnType<typeof vi.spyOn>;
  forward: ReturnType<typeof vi.spyOn>;
};

beforeEach(() => {
  recorded = [];
  responder = ndjson([{ type: "token", text: "Mer" }, { type: "token", text: "haba" }, doneEvent("Merhaba", { totalTokens: 42 })]);
  process.env.AI_API_BASE_URL = baseUrl;
  process.env.AI_SERVICE_SECRET = SECRET;
  delete process.env.AI_COACH_ORCHESTRATION_IN_AI_API;

  vi.spyOn(serverAuth, "getAuthenticatedUser").mockResolvedValue({ id: SESSION_ID, email: null } as never);
  vi.spyOn(rateLimit, "checkWriteRateLimit").mockResolvedValue({ allowed: true } as never);
  vi.spyOn(rateLimit, "assertWriteRateLimit").mockResolvedValue(undefined as never);

  const ownerDown = () => Promise.reject(new Error("owner client must not be called in this test"));
  spies = {
    // Pass-through spy: if the flag-on path ever reached Core's orchestrator, the count below would bite.
    core: vi.spyOn(coach, "askAiCoachCore"),
    progress: vi.spyOn(progressServiceClient, "systemGetAiContext").mockImplementation(ownerDown as never),
    exams: vi.spyOn(examsServiceClient, "systemGetAiContext").mockImplementation(ownerDown as never),
    planner: vi.spyOn(plannerServiceClient, "systemGetToday").mockImplementation(ownerDown as never),
    settings: vi.spyOn(settingsServiceClient, "systemGetSettings").mockImplementation(ownerDown as never),
    rls: vi.spyOn(rlsClient, "withRlsReadDb").mockImplementation(ownerDown as never),
    append: vi.spyOn(aiServiceClient, "systemAppendThreadMessage").mockResolvedValue(null),
    createThread: vi.spyOn(aiServiceClient, "systemCreateThread").mockResolvedValue(null),
    getThread: vi.spyOn(aiServiceClient, "systemGetThread").mockResolvedValue(null),
    getMessages: vi.spyOn(aiServiceClient, "systemGetThreadMessages").mockResolvedValue(null),
    consumeRateLimit: vi.spyOn(aiServiceClient, "systemConsumeRateLimit").mockResolvedValue(null),
    recordUsage: vi.spyOn(aiServiceClient, "systemRecordUsage").mockResolvedValue(null),
    forward: vi.spyOn(aiServiceClient, "systemCoachAskStream"),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

function post(body: unknown): Request {
  return new Request("http://localhost:3000/api/ai-coach/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function readEvents(res: Response): Promise<Array<Record<string, unknown>>> {
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l.trim().length > 0)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

function expectNoCoreOrchestration(): void {
  expect(spies.core).not.toHaveBeenCalled();
  expect(spies.progress).not.toHaveBeenCalled();
  expect(spies.exams).not.toHaveBeenCalled();
  expect(spies.planner).not.toHaveBeenCalled();
  expect(spies.settings).not.toHaveBeenCalled();
  expect(spies.rls).not.toHaveBeenCalled();
  expect(spies.consumeRateLimit).not.toHaveBeenCalled();
  expect(spies.recordUsage).not.toHaveBeenCalled();
  expect(spies.createThread).not.toHaveBeenCalled();
  expect(spies.getThread).not.toHaveBeenCalled();
  expect(spies.getMessages).not.toHaveBeenCalled();
  expect(spies.append).not.toHaveBeenCalled();
}

describe("W10-B · flag parsing (off by default, fail closed to the legacy path)", () => {
  it.each([
    [undefined, false],
    ["", false],
    ["false", false],
    ["0", false],
    ["yes", false],
    ["on", false],
    ["true", true],
    [" TRUE ", true],
    ["1", true],
  ])("AI_COACH_ORCHESTRATION_IN_AI_API=%j → %s", (value, expected) => {
    restoreEnv("AI_COACH_ORCHESTRATION_IN_AI_API", value);
    expect(isCoachOrchestrationInAiApiEnabled()).toBe(expected);
  });
});

describe("W10-B · flag off → today's Core path, 0 forwards", () => {
  it("route: askAiCoachCore runs for the session user; nothing reaches ai-api's coach route", async () => {
    spies.core.mockResolvedValue({
      threadId: THREAD_ID,
      message: { id: MESSAGE_ID, threadId: THREAD_ID, userId: SESSION_ID, role: "assistant", content: "hi", createdAt: new Date(CREATED_AT) },
      usage: undefined,
    } as never);

    const res = await aiCoachAskPost(post({ message: "ping" }));
    const events = await readEvents(res);

    expect(res.status).toBe(200);
    expect(spies.core).toHaveBeenCalledTimes(1);
    expect(spies.core.mock.calls[0]![0]).toBe(SESSION_ID);
    expect(spies.forward).not.toHaveBeenCalled();
    expect(recorded).toHaveLength(0);
    expect(events.map((e) => e.type)).toEqual(["done"]);
  });

  it("action: askAiCoachCore runs; 0 forwards", async () => {
    spies.core.mockResolvedValue({ threadId: THREAD_ID, message: { content: "hi" } } as never);
    const result = await askAiCoach({ message: "ping" });
    expect(result.ok).toBe(true);
    expect(spies.core).toHaveBeenCalledTimes(1);
    expect(spies.forward).not.toHaveBeenCalled();
    expect(recorded).toHaveLength(0);
  });
});

describe("W10-B · flag on → exactly one forward, no Core orchestration", () => {
  beforeEach(() => {
    process.env.AI_COACH_ORCHESTRATION_IN_AI_API = "true";
  });

  it("route: one POST to the coach route as `core` with the session userId; a body userId is never forwarded", async () => {
    const res = await aiCoachAskPost(post({ message: "ping", userId: ATTACKER_ID, user_id: ATTACKER_ID, threadId: THREAD_ID }));
    const events = await readEvents(res);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/x-ndjson; charset=utf-8");
    expect(recorded).toHaveLength(1);
    const [req] = recorded;
    expect(req!.method).toBe("POST");
    expect(req!.url).toBe(AI_COACH_ASK_ROUTE_PATH);
    expect(req!.headers["x-service-caller"]).toBe("core");
    expect(req!.headers["x-service-auth"]).toBe(SECRET);
    expect(req!.headers.authorization).toBeUndefined();
    expect(req!.headers.cookie).toBeUndefined();
    expect(JSON.parse(req!.body)).toEqual({ userId: SESSION_ID, message: "ping", threadId: THREAD_ID });
    expect(Object.keys(JSON.parse(req!.body)).sort()).toEqual(["message", "threadId", "userId"]);
    expect(req!.body).not.toContain(ATTACKER_ID);

    expect(events).toEqual([
      { type: "token", text: "Mer" },
      { type: "token", text: "haba" },
      {
        type: "done",
        threadId: THREAD_ID,
        message: { id: MESSAGE_ID, threadId: THREAD_ID, userId: SESSION_ID, role: "assistant", content: "Merhaba", createdAt: CREATED_AT },
        usage: { totalTokens: 42 },
      },
    ]);
    expectNoCoreOrchestration();
  });

  it("route: the photo is forwarded as `image` (the only other body field)", async () => {
    // A minimal valid PNG signature payload (Core's validator checks the magic bytes).
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString("base64");
    const imageDataUrl = `data:image/png;base64,${png}`;
    const res = await aiCoachAskPost(post({ message: "bu soru", imageDataUrl }));
    await readEvents(res);

    expect(recorded).toHaveLength(1);
    expect(JSON.parse(recorded[0]!.body)).toEqual({ userId: SESSION_ID, message: "bu soru", image: imageDataUrl });
    expectNoCoreOrchestration();
  });

  it("route: an invalid photo fails with Core's own text and is never forwarded", async () => {
    const res = await aiCoachAskPost(post({ message: "bu soru", imageDataUrl: "data:text/plain;base64,aGVsbG8=" }));
    const events = await readEvents(res);
    expect(recorded).toHaveLength(0);
    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe("error");
    expect(String(events[0]!.message)).toMatch(/^Yalnızca /);
    expectNoCoreOrchestration();
  });

  it("route: a done without usage keeps the browser `done` shape (no usage key)", async () => {
    responder = ndjson([doneEvent("Tamam")]);
    const events = await readEvents(await aiCoachAskPost(post({ message: "ping" })));
    expect(events).toEqual([
      {
        type: "done",
        threadId: THREAD_ID,
        message: { id: MESSAGE_ID, threadId: THREAD_ID, userId: SESSION_ID, role: "assistant", content: "Tamam", createdAt: CREATED_AT },
      },
    ]);
  });

  it("action: one forward; the result is Core's AskAiCoachResult (createdAt as a Date)", async () => {
    const result = await askAiCoach({ message: "ping", userId: ATTACKER_ID } as never);
    expect(result).toEqual({
      ok: true,
      data: {
        threadId: THREAD_ID,
        message: { id: MESSAGE_ID, threadId: THREAD_ID, userId: SESSION_ID, role: "assistant", content: "Merhaba", createdAt: new Date(CREATED_AT) },
        usage: { totalTokens: 42 },
      },
    });
    expect(recorded).toHaveLength(1);
    expect(JSON.parse(recorded[0]!.body)).toEqual({ userId: SESSION_ID, message: "ping" });
    expectNoCoreOrchestration();
  });

  it("an ai-api `error` with one of Core's safe AI texts reaches the browser unchanged", async () => {
    responder = ndjson([{ type: "error", message: RATE_LIMITED_TEXT }]);
    const events = await readEvents(await aiCoachAskPost(post({ message: "ping" })));
    expect(events).toEqual([{ type: "error", message: RATE_LIMITED_TEXT }]);
    expect(spies.append).not.toHaveBeenCalled();

    const actionResult = await askAiCoach({ message: "ping" });
    expect(actionResult).toEqual({ ok: false, error: RATE_LIMITED_TEXT });
  });

  it("an ai-api `error` with any other text is reduced to the generic fallback (allowlist, fail closed)", async () => {
    responder = ndjson([{ type: "token", text: "yar" }, { type: "error", message: "upstream said: postgres://secret@db" }]);
    const events = await readEvents(await aiCoachAskPost(post({ message: "ping" })));
    expect(events).toEqual([
      { type: "token", text: "yar" },
      { type: "error", message: GENERIC_ERROR },
    ]);
    expect(JSON.stringify(events)).not.toContain("postgres://");
  });
});

describe("W10-B · flag on, ai-api unavailable or misbehaving → the existing error event, no Core thread write", () => {
  beforeEach(() => {
    process.env.AI_COACH_ORCHESTRATION_IN_AI_API = "1";
  });

  it("ai-api down (connection refused) → one `error` event, no systemAppendThreadMessage", async () => {
    process.env.AI_API_BASE_URL = deadUrl;
    const res = await aiCoachAskPost(post({ message: "ping" }));
    const events = await readEvents(res);
    expect(res.status).toBe(200);
    expect(events).toEqual([{ type: "error", message: GENERIC_ERROR }]);
    expect(spies.forward).toHaveBeenCalledTimes(1);
    expectNoCoreOrchestration();

    const actionResult = await askAiCoach({ message: "ping" });
    expect(actionResult).toEqual({ ok: false, error: GENERIC_ERROR });
    expect(spies.append).not.toHaveBeenCalled();
  });

  it("ai-api answers non-2xx → `error`, the response body is never relayed", async () => {
    responder = (_req, res) => {
      res.writeHead(403, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid service credential." }));
    };
    const events = await readEvents(await aiCoachAskPost(post({ message: "ping" })));
    expect(events).toEqual([{ type: "error", message: GENERIC_ERROR }]);
    expect(spies.append).not.toHaveBeenCalled();
  });

  it("no Core → ai-api credential → fails closed before any request", async () => {
    delete process.env.AI_SERVICE_SECRET;
    const events = await readEvents(await aiCoachAskPost(post({ message: "ping" })));
    expect(events).toEqual([{ type: "error", message: GENERIC_ERROR }]);
    expect(recorded).toHaveLength(0);
  });

  it("a stream that ends without a terminal event, or carries an invalid event, is an error (never a fake done)", async () => {
    responder = ndjson([{ type: "token", text: "yarım" }]);
    expect(await readEvents(await aiCoachAskPost(post({ message: "ping" })))).toEqual([
      { type: "token", text: "yarım" },
      { type: "error", message: GENERIC_ERROR },
    ]);

    responder = ndjson([{ type: "done", threadId: THREAD_ID, message: { content: "eksik" } }]);
    expect(await readEvents(await aiCoachAskPost(post({ message: "ping" })))).toEqual([{ type: "error", message: GENERIC_ERROR }]);

    responder = (_req, res) => {
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.end("not json\n");
    };
    expect(await readEvents(await aiCoachAskPost(post({ message: "ping" })))).toEqual([{ type: "error", message: GENERIC_ERROR }]);
    expect(spies.append).not.toHaveBeenCalled();
  });

  it("ai-api that never answers → the error within the client timeout (idle-bounded)", async () => {
    responder = () => {
      // Accept the request and never answer.
    };
    const client = new AiServiceClient({ baseUrl, serviceSecret: SECRET, coachStreamIdleTimeoutMs: 200 });
    const started = Date.now();
    await expect(askAiCoachViaAiApi(SESSION_ID, { message: "ping" }, () => undefined, client)).rejects.toThrow(
      "ai-api coach ask failed",
    );
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(spies.append).not.toHaveBeenCalled();
  });

  it("ai-api that stalls mid-stream → the idle timeout fires; tokens already relayed stay, no done", async () => {
    responder = (_req, res) => {
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.write(`${JSON.stringify({ type: "token", text: "ilk" })}\n`);
      // ...then silence.
    };
    const client = new AiServiceClient({ baseUrl, serviceSecret: SECRET, coachStreamIdleTimeoutMs: 200 });
    const tokens: string[] = [];
    await expect(askAiCoachViaAiApi(SESSION_ID, { message: "ping" }, (d) => tokens.push(d), client)).rejects.toThrow();
    expect(tokens).toEqual(["ilk"]);
  });
});

describe("W10-B · the forwarded stream's idle bound (per chunk, never shorter than ai-api's longest silence)", () => {
  beforeEach(() => {
    process.env.AI_COACH_ORCHESTRATION_IN_AI_API = "1";
  });

  it("a healthy stream longer than the idle bound, with every gap inside it, ends in `done` (re-armed per chunk)", async () => {
    const pieces = ["Bir", " iki", " üç", " dört", " beş"];
    responder = (_req, res) => {
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      let i = 0;
      const tick = () => {
        if (i < pieces.length) {
          res.write(`${JSON.stringify({ type: "token", text: pieces[i] })}
`);
          i += 1;
          setTimeout(tick, 150);
          return;
        }
        res.end(`${JSON.stringify(doneEvent(pieces.join("")))}
`);
      };
      setTimeout(tick, 150);
    };
    // Total ≈ 900 ms > the 400 ms bound; every gap ≈ 150 ms < 400 ms. A single timer armed only before `fetch` would abort.
    const client = new AiServiceClient({ baseUrl, serviceSecret: SECRET, coachStreamIdleTimeoutMs: 400 });
    const tokens: string[] = [];
    const started = Date.now();
    const result = await askAiCoachViaAiApi(SESSION_ID, { message: "ping" }, (d) => tokens.push(d), client);
    expect(Date.now() - started).toBeGreaterThan(400);
    expect(tokens).toEqual(pieces);
    expect(result.message.content).toBe("Bir iki üç dört beş");
  });

  it("the coach stream does not use the generic `timeoutMs`: a silence longer than it still ends in `done`", async () => {
    responder = (_req, res) => {
      setTimeout(() => ndjson([{ type: "token", text: "geç" }, doneEvent("geç")])(_req, res), 400);
    };
    const client = new AiServiceClient({ baseUrl, serviceSecret: SECRET, timeoutMs: 100, coachStreamIdleTimeoutMs: 5_000 });
    const result = await askAiCoachViaAiApi(SESSION_ID, { message: "ping" }, () => undefined, client);
    expect(result.message.content).toBe("geç");
  });

  it("a default client arms the coach stream with AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS, not the generic 60 s", async () => {
    const delays: unknown[] = [];
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      delays.push(ms);
      return realSetTimeout(fn, ms, ...rest);
    }) as typeof setTimeout);
    const client = new AiServiceClient({ baseUrl, serviceSecret: SECRET });
    const outcome = await client.systemCoachAskStream({ userId: SESSION_ID, message: "ping" }, () => undefined);
    vi.mocked(globalThis.setTimeout).mockRestore();
    expect(outcome.kind).toBe("done");
    expect(delays).toContain(AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS);
    expect(delays).not.toContain(60_000);
  });

  it("the default bound covers ai-api's worst-case silent window, computed from ai-api's own model catalog", () => {
    // deep_with_critic sends no token until the end: pre-answer retrieval embedding, then the deepReasoning candidate
    // and its one fastCoach fallback, the critic, the fastCoach synthesis and the safety gate, one after another.
    const aiApiDeepWithCriticSilenceMs =
      aiApiResolveTimeoutMs("embedding") +
      aiApiResolveTimeoutMs("deepReasoning") +
      aiApiResolveTimeoutMs("fastCoach") +
      aiApiResolveTimeoutMs("critic") +
      aiApiResolveTimeoutMs("fastCoach") +
      aiApiResolveTimeoutMs("safety");
    // vision sends its single token only after the whole image call.
    const aiApiVisionSilenceMs = aiApiResolveTimeoutMs("embedding") + aiApiResolveTimeoutMs("vision");
    expect(AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS).toBeGreaterThan(aiApiDeepWithCriticSilenceMs);
    expect(AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS).toBeGreaterThan(aiApiVisionSilenceMs);
    // The derivation reads Core's catalog; it must agree with ai-api's, role by role.
    for (const role of ["fastCoach", "deepReasoning", "critic", "vision", "embedding", "safety"] as const) {
      expect(coreResolveTimeoutMs(role), role).toBe(aiApiResolveTimeoutMs(role));
    }
  });
});
