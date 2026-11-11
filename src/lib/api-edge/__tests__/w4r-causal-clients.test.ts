/**
 * @fileoverview W4-R — the edge clients that hand a command's causal position to the action through a callback
 * (exams update / delete, insight read / archive, wrong-answer create / delete, topic completion) validate it and call
 * back ONLY for a successful command (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R" R4).
 *
 * Against a stub `fetch` answering the way the owner routes do:
 *  - a valid `causal` on a successful response calls the callback exactly once with a fresh, validated token (extra
 *    fields dropped, never the body's own object);
 *  - a malformed `causal`, an unsuccessful body (`success: false` / `ok: false`), a non-2xx status and a thrown fetch
 *    never call it.
 *
 * The action tests mock these clients whole, so without this file an unvalidated or failure-path callback would pass
 * unnoticed. Synthetic values only.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CausalWriteToken } from "@kpss/contracts";
import { AnalyticsServiceClient } from "../analytics-client";
import { ExamsServiceClient } from "../exams-client";
import { ProgressServiceClient } from "../progress-client";

const ID = "2b3c4d5e-6f70-4a81-92a3-b4c5d6e7f809";
const JWT = "synthetic-w4r-client-jwt";
const BASE = "http://127.0.0.1:59999";

type Answer = { status: number; body: unknown } | "throw";

let answer: Answer;
const fetchStub = vi.fn(async (): Promise<Response> => {
  if (answer === "throw") throw new TypeError("fetch failed");
  return new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: { "content-type": "application/json" },
  });
});

beforeEach(() => {
  fetchStub.mockClear();
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

interface ClientCase {
  readonly name: string;
  readonly token: CausalWriteToken;
  /** The success flag of the owner body (`success` for exams, `ok` otherwise). */
  readonly flag: "success" | "ok";
  /** Runs the client method; returns its result, or "threw" when it rejects (analytics mutations surface failures). */
  readonly run: (onCausal: (t: CausalWriteToken) => void) => Promise<boolean | "threw">;
}

const settle = async (p: Promise<boolean>): Promise<boolean | "threw"> => p.catch(() => "threw" as const);

const exams = new ExamsServiceClient({ baseUrl: BASE });
const analytics = new AnalyticsServiceClient({ baseUrl: BASE });
const progress = new ProgressServiceClient({ baseUrl: BASE });

const EXAM_PAYLOAD = {
  date: "2026-11-10",
  name: "Deneme",
  publisher: null,
  type: "genel_deneme" as const,
  durationMin: null,
  totalQuestions: 120,
  note: null,
  subjectResults: [],
  topicResults: [],
};

const CASES: readonly ClientCase[] = [
  {
    name: "exams.updateExam",
    token: { stream: "assessment.exams", streamSequence: 3 },
    flag: "success",
    run: (cb) => settle(exams.updateExam(JWT, ID, EXAM_PAYLOAD, cb)),
  },
  {
    name: "exams.deleteExam",
    token: { stream: "assessment.exams", streamSequence: 4 },
    flag: "success",
    run: (cb) => settle(exams.deleteExam(JWT, ID, cb)),
  },
  {
    name: "analytics.markInsightRead",
    token: { stream: "analytics.insights", streamSequence: 6 },
    flag: "ok",
    run: (cb) => settle(analytics.markInsightRead(JWT, ID, cb)),
  },
  {
    name: "analytics.archiveInsight",
    token: { stream: "analytics.insights", streamSequence: 7 },
    flag: "ok",
    run: (cb) => settle(analytics.archiveInsight(JWT, ID, cb)),
  },
  {
    name: "progress.deleteWrongAnswer",
    token: { stream: "progress.review_items", streamSequence: 12 },
    flag: "ok",
    run: (cb) => settle(progress.deleteWrongAnswer(JWT, ID, cb)),
  },
];

describe("W4-R — edge clients call back only with a validated position of a successful command", () => {
  it.each(CASES)("$name: a valid causal on success calls back once with a fresh validated token", async (c) => {
    const causal = { ...c.token, extra: "never-forwarded" };
    answer = { status: 200, body: { [c.flag]: true, causal } };
    const cb = vi.fn();
    expect(await c.run(cb)).toBe(true);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledTimes(1);
    const [given] = cb.mock.calls[0] as [CausalWriteToken];
    expect(given).toEqual(c.token);
    expect(given).not.toBe(causal);
  });

  it.each(CASES)("$name: a malformed causal never calls back (the command result is unchanged)", async (c) => {
    for (const causal of [
      { stream: "learner.secrets", streamSequence: 5 },
      { stream: c.token.stream, streamSequence: 0 },
      { stream: c.token.stream, streamSequence: "5" },
      "planner.days:5",
    ]) {
      answer = { status: 200, body: { [c.flag]: true, causal } };
      const cb = vi.fn();
      expect(await c.run(cb)).toBe(true);
      expect(cb).not.toHaveBeenCalled();
    }
  });

  it.each(CASES)("$name: an unsuccessful body never calls back, even with a valid causal", async (c) => {
    answer = { status: 200, body: { [c.flag]: false, causal: c.token } };
    const cb = vi.fn();
    const result = await c.run(cb);
    // progress.deleteWrongAnswer reports transport success only; the others report the body flag
    if (c.name !== "progress.deleteWrongAnswer") expect(result).toBe(false);
    expect(cb).not.toHaveBeenCalled();
  });

  it.each(CASES)("$name: a non-2xx status or a thrown fetch never calls back", async (c) => {
    for (const a of [{ status: 500, body: { [c.flag]: true, causal: c.token } }, { status: 404, body: { causal: c.token } }, "throw"] as const) {
      answer = a;
      const cb = vi.fn();
      const result = await c.run(cb);
      expect(result === false || result === "threw").toBe(true);
      expect(cb).not.toHaveBeenCalled();
    }
  });
});

/**
 * The two Progress creates whose response body is also handed to the action (wrong-answer create, topic completion):
 * besides the callback rules above, the returned body NEVER carries the position (the action returns it to the browser).
 */
interface BodyCase {
  readonly name: string;
  readonly token: CausalWriteToken;
  /** A successful owner body without `causal`. */
  readonly success: Record<string, unknown>;
  /** A body the client must not treat as a successful command. */
  readonly unsuccessful: Record<string, unknown>;
  readonly run: (onCausal: (t: CausalWriteToken) => void) => Promise<unknown>;
}

const TOPIC = "sozcukte-anlam";
const WRONG_ANSWER = {
  subjectId: "turkce",
  topicId: TOPIC,
  difficulty: "orta" as const,
  mistakeReason: "bilgi_eksigi",
  correctReasoning: "synthetic",
  tags: [],
};

const BODY_CASES: readonly BodyCase[] = [
  {
    name: "progress.createWrongAnswer",
    token: { stream: "progress.review_items", streamSequence: 13 },
    success: { id: ID },
    unsuccessful: { id: "" },
    run: (cb) => progress.createWrongAnswer(JWT, WRONG_ANSWER, cb),
  },
  {
    name: "progress.setTopicCompleted",
    token: { stream: "progress.review_items", streamSequence: 14 },
    success: { topicId: TOPIC, isCompleted: true, srItemCreated: true },
    unsuccessful: { topicId: TOPIC, isCompleted: false, srItemCreated: false },
    run: (cb) => progress.setTopicCompleted(JWT, TOPIC, cb),
  },
];

describe("W4-R — Progress create clients: validated callback, and a body without the position", () => {
  it.each(BODY_CASES)("$name: a valid causal on success calls back once; the returned body has no causal", async (c) => {
    const causal = { ...c.token, extra: "never-forwarded" };
    answer = { status: 200, body: { ...c.success, causal } };
    const cb = vi.fn();
    const result = await c.run(cb);
    expect(result).toEqual(c.success);
    expect(JSON.stringify(result)).not.toContain("causal");
    expect(cb).toHaveBeenCalledTimes(1);
    const [given] = cb.mock.calls[0] as [CausalWriteToken];
    expect(given).toEqual(c.token);
    expect(given).not.toBe(causal);
  });

  it.each(BODY_CASES)("$name: no causal (nothing emitted) never calls back; the body is unchanged", async (c) => {
    answer = { status: 200, body: c.success };
    const cb = vi.fn();
    expect(await c.run(cb)).toEqual(c.success);
    expect(cb).not.toHaveBeenCalled();
  });

  it.each(BODY_CASES)("$name: a malformed causal is ignored (no callback, the result is unchanged)", async (c) => {
    for (const causal of [
      { stream: "learner.secrets", streamSequence: 5 },
      { stream: c.token.stream, streamSequence: 0 },
      { stream: c.token.stream, streamSequence: 1.5 },
      { stream: c.token.stream, streamSequence: "5" },
      "progress.review_items:5",
    ]) {
      answer = { status: 200, body: { ...c.success, causal } };
      const cb = vi.fn();
      const result = await c.run(cb);
      expect(result).toEqual(c.success);
      expect(JSON.stringify(result)).not.toContain("causal");
      expect(cb).not.toHaveBeenCalled();
    }
  });

  it.each(BODY_CASES)("$name: an unsuccessful body never calls back, even with a valid causal", async (c) => {
    answer = { status: 200, body: { ...c.unsuccessful, causal: c.token } };
    const cb = vi.fn();
    await c.run(cb);
    expect(cb).not.toHaveBeenCalled();
  });

  it.each(BODY_CASES)("$name: a non-2xx status or a thrown fetch returns null and never calls back", async (c) => {
    for (const a of [{ status: 500, body: { ...c.success, causal: c.token } }, { status: 400, body: { causal: c.token } }, "throw"] as const) {
      answer = a;
      const cb = vi.fn();
      expect(await c.run(cb)).toBeNull();
      expect(cb).not.toHaveBeenCalled();
    }
  });
});
