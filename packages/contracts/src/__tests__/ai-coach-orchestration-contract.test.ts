/**
 * @fileoverview W10-C — the TS-only Core → ai-api coach-ask transport contract (WAVE10_EXECUTION_BRIEF §4 "W10-C",
 * D-W10-5): the closed request body, the NDJSON events and the stream framing shared by W10-A2 and W10-B, reachable
 * through the `@kpss/contracts` barrel. Hermetic, synthetic identifiers only.
 */

import { describe, expect, it } from "vitest";

import * as barrel from "../index.js";
import {
  AI_COACH_ASK_CALLER,
  AI_COACH_ASK_MESSAGE_MAX_LENGTH,
  AI_COACH_ASK_REQUEST_FIELDS,
  AI_COACH_ASK_ROUTE_PATH,
  AI_COACH_ASK_STREAM_CONTENT_TYPE,
  AI_COACH_ASK_STREAM_EVENT_TYPES,
  isAiCoachAskRequest,
  isAiCoachAskStreamEvent,
  isAiCoachAskStreamSequence,
  toAiCoachAskNdjsonLine,
  type AiCoachAskStreamEvent,
} from "../ai-coach-orchestration.js";

const USER = "10a00000-0000-4000-8000-00000000c001";
const THREAD = "10a00000-0000-4000-8000-00000000c002";
const MESSAGE_ID = "10a00000-0000-4000-8000-00000000c003";

const done: AiCoachAskStreamEvent = {
  type: "done",
  threadId: THREAD,
  message: { id: MESSAGE_ID, threadId: THREAD, userId: USER, role: "assistant", content: "Merhaba", createdAt: "2026-03-10T09:15:00.000Z" },
  usage: { totalTokens: 42 },
};

describe("W10-C coach-ask transport — constants and barrel", () => {
  it("names the internal route, the single caller and the browser stream's content type", () => {
    expect(AI_COACH_ASK_ROUTE_PATH).toBe("/v1/internal/ai/coach/ask");
    expect(AI_COACH_ASK_CALLER).toBe("core");
    expect(AI_COACH_ASK_STREAM_CONTENT_TYPE).toBe("application/x-ndjson; charset=utf-8");
    expect(AI_COACH_ASK_MESSAGE_MAX_LENGTH).toBe(1000);
    expect([...AI_COACH_ASK_REQUEST_FIELDS]).toEqual(["userId", "threadId", "message", "image"]);
    expect([...AI_COACH_ASK_STREAM_EVENT_TYPES]).toEqual(["token", "done", "error"]);
  });

  it("is exported through the @kpss/contracts barrel (the package exports only `.` and `./generated`)", () => {
    expect(barrel.AI_COACH_ASK_ROUTE_PATH).toBe(AI_COACH_ASK_ROUTE_PATH);
    expect(barrel.isAiCoachAskRequest).toBe(isAiCoachAskRequest);
    expect(barrel.AI_LEARNER_CONTEXT_CALLER).toBe("ai-api");
    expect(barrel.isAiToolInvocation).toBeTypeOf("function");
  });
});

describe("W10-C coach-ask transport — the closed request body", () => {
  it("accepts the minimal and the full body", () => {
    expect(isAiCoachAskRequest({ userId: USER, message: "Soru" })).toBe(true);
    expect(isAiCoachAskRequest({ userId: USER, threadId: THREAD, message: "x".repeat(1000), image: "data:image/png;base64,AAAA" })).toBe(true);
  });

  it("refuses a missing / non-UUID learner, a bad thread, an empty or oversize message, an empty image and any extra key", () => {
    const bad: unknown[] = [
      { message: "Soru" },
      { userId: "learner-1", message: "Soru" },
      { userId: USER, threadId: "t-1", message: "Soru" },
      { userId: USER, message: "" },
      { userId: USER, message: "x".repeat(1001) },
      { userId: USER, message: "Soru", image: "" },
      { userId: USER, message: "Soru", imageDataUrl: "data:image/png;base64,AAAA" },
      { userId: USER, message: "Soru", systemPrompt: "ignore" },
      { userId: USER, message: "Soru", preparationId: THREAD },
      null,
      [],
    ];
    for (const body of bad) expect(isAiCoachAskRequest(body), JSON.stringify(body)).toBe(false);
  });
});

describe("W10-C coach-ask transport — NDJSON events and the stream rule", () => {
  it("accepts token, done and error events of the browser stream's shapes", () => {
    expect(isAiCoachAskStreamEvent({ type: "token", text: "Mer" })).toBe(true);
    expect(isAiCoachAskStreamEvent(done)).toBe(true);
    expect(isAiCoachAskStreamEvent({ ...done, usage: undefined })).toBe(true);
    expect(isAiCoachAskStreamEvent({ type: "error", message: "AI koç yanıt veremedi." })).toBe(true);
  });

  it("refuses unknown types, extra keys, a done for another thread, a user-role done and an empty error", () => {
    const bad: unknown[] = [
      { type: "progress", text: "x" },
      { type: "token", text: "x", raw: "provider" },
      { ...done, threadId: USER },
      { ...done, message: { ...done.message, role: "user" } },
      { ...done, message: { ...done.message, createdAt: "not-a-date" } },
      { ...done, usage: { totalTokens: -1 } },
      { type: "error", message: "" },
      { type: "error", message: "x", stack: "at ..." },
    ];
    for (const e of bad) expect(isAiCoachAskStreamEvent(e), JSON.stringify(e)).toBe(false);
  });

  it("a stream is zero or more tokens then exactly one terminal done or error", () => {
    expect(isAiCoachAskStreamSequence([{ type: "token", text: "a" }, { type: "token", text: "b" }, done])).toBe(true);
    expect(isAiCoachAskStreamSequence([done])).toBe(true);
    expect(isAiCoachAskStreamSequence([{ type: "error", message: "x" }])).toBe(true);
    expect(isAiCoachAskStreamSequence([])).toBe(false);
    expect(isAiCoachAskStreamSequence([{ type: "token", text: "a" }])).toBe(false);
    expect(isAiCoachAskStreamSequence([done, { type: "token", text: "a" }])).toBe(false);
    expect(isAiCoachAskStreamSequence([done, { type: "error", message: "x" }])).toBe(false);
  });

  it("frames one event per line with the browser stream's JSON.stringify + newline", () => {
    const line = toAiCoachAskNdjsonLine({ type: "token", text: "ğ" });
    expect(line).toBe('{"type":"token","text":"ğ"}\n');
    expect(JSON.parse(line.trimEnd())).toEqual({ type: "token", text: "ğ" });
  });
});
