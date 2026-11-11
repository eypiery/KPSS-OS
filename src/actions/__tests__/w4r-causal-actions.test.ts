/**
 * W4-R — the BFF write paths record the command's causal position into the session highwater
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R"; PLATFORM_ARCHITECTURE §R6).
 *
 * For every dashboard-input server action (task status, rest day, study session create / update / delete, exam create /
 * update / delete, review submit, wrong-answer create / delete, topic completion, insight read / archive — plus
 * createExam's follow-up planner append), against mocked owner edge clients that answer the way the owner routes do:
 *  - a successful command whose owner response carries `causal` records exactly that position for the signed-in learner;
 *  - a response without `causal` (nothing emitted) or with a malformed one records nothing (`undefined` is a no-op);
 *  - a failed command records nothing;
 *  - the action's own result is unchanged and never carries the causal position to the browser;
 *  - a highwater that cannot be recorded never fails the command.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CausalWriteToken } from "@kpss/contracts";

const h = vi.hoisted(() => ({
  userId: "5e1f0c2a-7b3d-4c8e-9a6f-1d2e3f4a5b6c",
  recordCausalWrite: vi.fn(async () => undefined),
  setTaskStatus: vi.fn(),
  declareRestDay: vi.fn(),
  appendTask: vi.fn(async () => ({})),
  createStudySession: vi.fn(),
  updateStudySession: vi.fn(),
  deleteStudySession: vi.fn(),
  submitReview: vi.fn(),
  deleteWrongAnswer: vi.fn(),
  createWrongAnswer: vi.fn(),
  setTopicCompleted: vi.fn(),
  createExam: vi.fn(),
  updateExam: vi.fn(),
  deleteExam: vi.fn(),
  markInsightRead: vi.fn(),
  archiveInsight: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: async () => ({ id: h.userId, email: "w4r@kpss.test" }),
  getAuthenticatedUserToken: async () => "synthetic-w4r-user-jwt",
}));
vi.mock("@/lib/rate-limit", () => ({
  assertWriteRateLimit: async () => undefined,
  toActionResultError: (_err: unknown, message: string) => ({ ok: false, error: message }),
}));
vi.mock("@/lib/causal-highwater", () => ({ recordCausalWrite: h.recordCausalWrite }));
vi.mock("@/lib/temporary-progress-planner-reconcile", () => ({ reconcilePlannerTasks: async () => undefined }));
vi.mock("@/lib/api-edge/planner-client", () => ({
  plannerServiceClient: { setTaskStatus: h.setTaskStatus, declareRestDay: h.declareRestDay, appendTask: h.appendTask },
}));
vi.mock("@/lib/api-edge/progress-client", () => ({
  progressServiceClient: {
    createStudySession: h.createStudySession,
    updateStudySession: h.updateStudySession,
    deleteStudySession: h.deleteStudySession,
    submitReview: h.submitReview,
    deleteWrongAnswer: h.deleteWrongAnswer,
    createWrongAnswer: h.createWrongAnswer,
    setTopicCompleted: h.setTopicCompleted,
  },
}));
vi.mock("@/lib/api-edge/exams-client", () => ({
  examsServiceClient: { createExam: h.createExam, updateExam: h.updateExam, deleteExam: h.deleteExam },
}));
vi.mock("@/lib/api-edge/analytics-client", () => ({
  analyticsServiceClient: { markInsightRead: h.markInsightRead, archiveInsight: h.archiveInsight },
}));

import { setTaskStatus } from "@/actions/tasks";
import { declareRestDay } from "@/actions/program";
import { createStudySession, deleteStudySession, updateStudySession } from "@/actions/study-sessions";
import { submitReview } from "@/actions/sr";
import { createWrongAnswer, deleteWrongAnswer } from "@/actions/wrong-answers";
import { setTopicCompleted } from "@/actions/topics";
import { CANONICAL_TOPICS } from "@kpss/curriculum";
import { MISTAKE_REASONS } from "@/db/schema/taxonomies";
import { createExam, deleteExam, updateExam } from "@/actions/exams";
import { archiveInsight, markInsightRead } from "@/actions/insights";

const ID = "2b3c4d5e-6f70-4a81-92a3-b4c5d6e7f809";
const planner = (n: number): CausalWriteToken => ({ stream: "planner.days", streamSequence: n });

const SESSION_INPUT = { subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 10, correct: 6, wrong: 3, blank: 1 };
const SESSION_SUMMARY = { id: ID, subjectId: "matematik", topicId: "temel-kavramlar", taskId: null, questionCount: 10, correct: 6, wrong: 3, blank: 1 };
const IMPACT = { affectedTaskIds: [], affectedDates: ["2026-11-11"] };
const EXAM_INPUT = {
  date: "2026-11-10",
  name: "Deneme",
  type: "genel_deneme" as const,
  totalQuestions: 120,
  subjectResults: [{ subjectId: "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e", correct: 10, wrong: 4, blank: 1 }],
  topicResults: [],
};
const TOPIC_KEY = CANONICAL_TOPICS[0].key;
const WRONG_ANSWER_INPUT = {
  subjectId: CANONICAL_TOPICS[0].subjectKey,
  topicId: TOPIC_KEY,
  difficulty: "orta" as const,
  mistakeReason: MISTAKE_REASONS[0],
  correctReasoning: "w4r-action",
  tags: [],
};
const TOPIC_COMPLETED = { topicId: TOPIC_KEY, isCompleted: true, srItemCreated: true };
const REVIEW = { srItemId: ID, stepBefore: 1, stepAfter: 3, statusAfter: "aktif" as const, nextReviewDate: "2026-11-14" };

/** An owner response "with causal" (owner callbacks are invoked the way the edge clients do). */
interface Case {
  readonly name: string;
  readonly token: CausalWriteToken;
  /** Installs the owner mock answering WITH the token (or without it when `token` is undefined / malformed). */
  readonly install: (causal: unknown) => void;
  readonly run: () => Promise<{ ok: boolean; data?: unknown }>;
  readonly failOwner: () => void;
}

const callbackOwner = (fn: ReturnType<typeof vi.fn>, result: unknown = true) => (causal: unknown) =>
  fn.mockImplementation(async (...args: unknown[]) => {
    const onCausal = args.find((a): a is (t: CausalWriteToken) => void => typeof a === "function");
    // the edge client only ever forwards a VALIDATED token (see exams-client / analytics-client)
    if (onCausal && typeof causal === "object" && causal !== null && "stream" in causal) onCausal(causal as CausalWriteToken);
    return result;
  });

/** The owners whose edge client validates the position and hands it over through a callback. */
const CALLBACK_OWNERS = ["updateExam", "deleteExam", "markInsightRead", "archiveInsight", "deleteWrongAnswer", "createWrongAnswer", "setTopicCompleted"];

const CASES: readonly Case[] = [
  {
    name: "setTaskStatus",
    token: planner(7),
    install: (causal) => h.setTaskStatus.mockResolvedValue({ id: ID, status: "tamamlandi", ...(causal === undefined ? {} : { causal }) }),
    run: () => setTaskStatus({ taskId: ID, status: "tamamlandi" }),
    failOwner: () => h.setTaskStatus.mockRejectedValue(new Error("Planner API 404")),
  },
  {
    name: "declareRestDay",
    token: planner(9),
    install: (causal) => h.declareRestDay.mockResolvedValue({ ok: true, ...(causal === undefined ? {} : { causal }) }),
    run: () => declareRestDay({ programDayId: ID }),
    failOwner: () => h.declareRestDay.mockRejectedValue(new Error("Planner API 400")),
  },
  {
    name: "createStudySession",
    token: { stream: "progress.study_sessions", streamSequence: 3 },
    install: (causal) => h.createStudySession.mockResolvedValue({ summary: SESSION_SUMMARY, impact: IMPACT, ...(causal === undefined ? {} : { causal }) }),
    run: () => createStudySession(SESSION_INPUT),
    failOwner: () => h.createStudySession.mockResolvedValue(null),
  },
  {
    name: "updateStudySession",
    token: { stream: "progress.study_sessions", streamSequence: 4 },
    install: (causal) => h.updateStudySession.mockResolvedValue({ success: true, impact: IMPACT, ...(causal === undefined ? {} : { causal }) }),
    run: () => updateStudySession({ id: ID, ...SESSION_INPUT }),
    failOwner: () => h.updateStudySession.mockResolvedValue(null),
  },
  {
    name: "deleteStudySession",
    token: { stream: "progress.study_sessions", streamSequence: 5 },
    install: (causal) => h.deleteStudySession.mockResolvedValue({ success: true, impact: IMPACT, ...(causal === undefined ? {} : { causal }) }),
    run: () => deleteStudySession(ID),
    failOwner: () => h.deleteStudySession.mockResolvedValue(null),
  },
  {
    name: "submitReview",
    token: { stream: "progress.review_items", streamSequence: 11 },
    install: (causal) => h.submitReview.mockResolvedValue({ ...REVIEW, ...(causal === undefined ? {} : { causal }) }),
    run: () => submitReview({ srItemId: ID, result: "hatirladim" }),
    failOwner: () => h.submitReview.mockResolvedValue(null),
  },
  {
    // review finding 1: the delete removes the wrong answer's (possibly due) review items
    name: "deleteWrongAnswer",
    token: { stream: "progress.review_items", streamSequence: 12 },
    install: callbackOwner(h.deleteWrongAnswer),
    run: () => deleteWrongAnswer(ID),
    failOwner: () => h.deleteWrongAnswer.mockResolvedValue(false),
  },
  {
    // the create inserts the wrong answer's review item (due tomorrow; a review-tile input once due)
    name: "createWrongAnswer",
    token: { stream: "progress.review_items", streamSequence: 13 },
    install: callbackOwner(h.createWrongAnswer, { id: ID }),
    run: () => createWrongAnswer(WRONG_ANSWER_INPUT),
    failOwner: () => h.createWrongAnswer.mockResolvedValue(null),
  },
  {
    // a completion that created the topic's review item
    name: "setTopicCompleted",
    token: { stream: "progress.review_items", streamSequence: 14 },
    install: callbackOwner(h.setTopicCompleted, TOPIC_COMPLETED),
    run: () => setTopicCompleted({ topicId: TOPIC_KEY }),
    failOwner: () => h.setTopicCompleted.mockResolvedValue(null),
  },
  {
    name: "createExam",
    token: { stream: "assessment.exams", streamSequence: 2 },
    install: (causal) => h.createExam.mockResolvedValue({ id: ID, ...(causal === undefined ? {} : { causal }) }),
    run: () => createExam(EXAM_INPUT),
    failOwner: () => h.createExam.mockResolvedValue(null),
  },
  {
    name: "updateExam",
    token: { stream: "assessment.exams", streamSequence: 3 },
    install: callbackOwner(h.updateExam),
    run: () => updateExam({ id: ID, ...EXAM_INPUT }),
    failOwner: () => h.updateExam.mockResolvedValue(false),
  },
  {
    name: "deleteExam",
    token: { stream: "assessment.exams", streamSequence: 4 },
    install: callbackOwner(h.deleteExam),
    run: () => deleteExam(ID),
    failOwner: () => h.deleteExam.mockResolvedValue(false),
  },
  {
    name: "markInsightRead",
    token: { stream: "analytics.insights", streamSequence: 6 },
    install: callbackOwner(h.markInsightRead),
    run: () => markInsightRead({ id: ID }),
    failOwner: () => h.markInsightRead.mockResolvedValue(false),
  },
  {
    name: "archiveInsight",
    token: { stream: "analytics.insights", streamSequence: 7 },
    install: callbackOwner(h.archiveInsight),
    run: () => archiveInsight({ id: ID }),
    failOwner: () => h.archiveInsight.mockResolvedValue(false),
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  h.recordCausalWrite.mockImplementation(async () => undefined);
  h.appendTask.mockImplementation(async () => ({}));
});

/** The token the action recorded (the last call), or `undefined` when it recorded nothing / a no-op `undefined`. */
function recorded(): CausalWriteToken | undefined {
  const calls = h.recordCausalWrite.mock.calls as unknown as Array<[string, CausalWriteToken | undefined]>;
  const meaningful = calls.filter(([, token]) => token !== undefined);
  expect(meaningful.length).toBeLessThanOrEqual(1);
  for (const [userId] of calls) expect(userId).toBe(h.userId);
  return meaningful[0]?.[1];
}

describe("W4-R — every dashboard-input action records the command's causal position", () => {
  it.each(CASES)("$name: a committed command with causal records exactly that position, and the result does not carry it", async (c) => {
    c.install(c.token);
    const result = await c.run();
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(recorded()).toEqual(c.token);
    expect(JSON.stringify(result)).not.toContain("causal");
    expect(JSON.stringify(result)).not.toContain(c.token.stream);
  });

  it.each(CASES)("$name: no causal (nothing emitted) records nothing", async (c) => {
    c.install(undefined);
    expect((await c.run()).ok).toBe(true);
    expect(recorded()).toBeUndefined();
  });

  it.each(CASES.filter((c) => !CALLBACK_OWNERS.includes(c.name)))(
    "$name: a malformed causal is never trusted",
    async (c) => {
      c.install({ stream: "learner.secrets", streamSequence: -1 });
      expect((await c.run()).ok).toBe(true);
      expect(recorded()).toBeUndefined();
    },
  );

  it.each(CASES)("$name: a failed command records nothing", async (c) => {
    c.failOwner();
    expect((await c.run()).ok).toBe(false);
    expect(recorded()).toBeUndefined();
  });

  it("createExam also records the follow-up planner append's position (today's tasks), after the exam's (review finding 2)", async () => {
    const exam: CausalWriteToken = { stream: "assessment.exams", streamSequence: 2 };
    const append = planner(21);
    h.createExam.mockResolvedValue({ id: ID, causal: exam });
    h.appendTask.mockResolvedValue({ id: ID, title: "Deneme — Analiz", causal: append });
    expect(await createExam(EXAM_INPUT)).toEqual({ ok: true, data: { id: ID } });
    const calls = h.recordCausalWrite.mock.calls as unknown as Array<[string, CausalWriteToken | undefined]>;
    expect(calls.map(([, t]) => t).filter((t) => t !== undefined)).toEqual([exam, append]);
    for (const [userId] of calls) expect(userId).toBe(h.userId);
  });

  it("createExam: a failed or malformed follow-up append records nothing for planner.days and never fails the action", async () => {
    const exam: CausalWriteToken = { stream: "assessment.exams", streamSequence: 2 };
    for (const answer of [
      () => h.appendTask.mockRejectedValue(new Error("Planner API 400")),
      () => h.appendTask.mockResolvedValue({ id: ID, causal: { stream: "planner.days", streamSequence: 0 } }),
    ]) {
      h.recordCausalWrite.mockClear();
      h.createExam.mockResolvedValue({ id: ID, causal: exam });
      answer();
      expect((await createExam(EXAM_INPUT)).ok).toBe(true);
      expect(recorded()).toEqual(exam);
    }
  });

  it("deleteWrongAnswer: a delete that removed no review item of the learner (no position) records nothing", async () => {
    h.deleteWrongAnswer.mockResolvedValue(true);
    expect(await deleteWrongAnswer(ID)).toEqual({ ok: true, data: null });
    expect(recorded()).toBeUndefined();
  });

  it("setTopicCompleted: a completion whose review item already existed (no position) records nothing", async () => {
    h.setTopicCompleted.mockResolvedValue({ topicId: TOPIC_KEY, isCompleted: true, srItemCreated: false });
    expect(await setTopicCompleted({ topicId: TOPIC_KEY })).toEqual({ ok: true, data: null });
    expect(recorded()).toBeUndefined();
  });

  it("createWrongAnswer / setTopicCompleted: the action results are exactly the pre-W4-R shapes", async () => {
    CASES.find((c) => c.name === "createWrongAnswer")!.install({ stream: "progress.review_items", streamSequence: 1 });
    expect(await createWrongAnswer(WRONG_ANSWER_INPUT)).toEqual({ ok: true, data: { id: ID } });
    CASES.find((c) => c.name === "setTopicCompleted")!.install({ stream: "progress.review_items", streamSequence: 1 });
    expect(await setTopicCompleted({ topicId: TOPIC_KEY })).toEqual({ ok: true, data: null });
  });

  it("the action results are exactly the pre-W4-R shapes", async () => {
    CASES.find((c) => c.name === "createExam")!.install(planner(1));
    expect(await createExam(EXAM_INPUT)).toEqual({ ok: true, data: { id: ID } });
    CASES.find((c) => c.name === "submitReview")!.install(planner(1));
    expect(await submitReview({ srItemId: ID, result: "hatirladim" })).toEqual({ ok: true, data: REVIEW });
  });
});
