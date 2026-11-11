/**
 * @fileoverview W4-R — the Progress command routes report the causal position of their write
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R"; PLATFORM_ARCHITECTURE §R6).
 *
 * Against the real PostgreSQL repositories (embedded PGlite under `npm test`): study-session create / update / delete
 * return, additively, `causal: { stream: "progress.study_sessions", streamSequence }` and a review submission returns
 * `causal: { stream: "progress.review_items", streamSequence }` (as do wrong-answer create / delete and a topic completion
 * that created the topic's SR item) — the `aggregateVersion` of the LAST source event the
 * transaction committed (= that learner stream's position right after the write). A refused write carries no `causal`
 * field. Every other field of the responses is unchanged. Synthetic learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import type { ProgressRepositories } from "../domain/types.js";
import { readReviewItemStreamSequence } from "../events/review-item-stream.js";
import { readStudySessionStreamSequence } from "../events/study-session-stream.js";

const TOKEN = "w4r-progress-jwt";

let db: TestPostgresInstance;
let repos: ProgressRepositories;
let app: ProgressAppInstance;
let base: string;
let userId: string;

async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

/** The learner's study-session stream position (the reader takes a transaction). */
async function studySessionSeq(): Promise<number> {
  return db.sql.begin((tx) => readStudySessionStreamSequence(tx, userId));
}

const SESSION = { subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 10, correct: 6, wrong: 3, blank: 1 };

beforeAll(async () => {
  db = await createTestProgressDatabase();
  repos = createPostgresProgressRepositories(db.sql);
  userId = randomUUID();
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN, { sub: userId, email: "w4r@kpss.test", role: "authenticated" });
  app = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w4r-causal" },
    verifier,
    repositories: repos,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

describe("W4-R — Progress command responses carry the causal position", () => {
  it("study session create / update / delete: causal = progress.study_sessions at the stream position after each write", async () => {
    const s0 = await studySessionSeq();

    const created = await call("POST", "/v1/study-sessions", SESSION);
    expect(created.status).toBe(200);
    const s1 = await studySessionSeq();
    expect(s1).toBe(s0 + 1);
    expect(created.json.causal).toEqual({ stream: "progress.study_sessions", streamSequence: s1 });
    const id = (created.json.summary as { id: string }).id;
    expect(created.json.impact).toBeDefined();

    const updated = await call("PUT", `/v1/study-sessions/${id}`, { ...SESSION, correct: 7, wrong: 2 });
    expect(updated.status).toBe(200);
    const s2 = await studySessionSeq();
    expect(s2).toBe(s1 + 1);
    expect(updated.json).toMatchObject({ success: true, causal: { stream: "progress.study_sessions", streamSequence: s2 } });

    const deleted = await call("DELETE", `/v1/study-sessions/${id}`);
    expect(deleted.status).toBe(200);
    const s3 = await studySessionSeq();
    expect(s3).toBe(s2 + 1);
    expect(deleted.json).toMatchObject({ success: true, causal: { stream: "progress.study_sessions", streamSequence: s3 } });
  });

  it("a refused study-session write (unknown id) carries no causal field and consumes no sequence", async () => {
    const before = await studySessionSeq();
    const res = await call("DELETE", `/v1/study-sessions/${randomUUID()}`);
    expect(res.status).toBe(404);
    expect(Object.prototype.hasOwnProperty.call(res.json, "causal")).toBe(false);
    expect(await studySessionSeq()).toBe(before);
  });

  it("review submit: causal = progress.review_items at the review-item stream position after the write", async () => {
    const item = await repos.sr.createSrItem(userId, { refType: "konu", topicId: "paragraf", nextReviewDate: "2026-09-01" });
    const before = await readReviewItemStreamSequence(db.sql, userId);
    const res = await call("POST", "/v1/reviews/submit", { srItemId: item.id, result: "hatirladim" });
    expect(res.status).toBe(200);
    const after = await readReviewItemStreamSequence(db.sql, userId);
    expect(after).toBe(before + 1);
    expect(res.json.causal).toEqual({ stream: "progress.review_items", streamSequence: after });
    expect(res.json.srItemId).toBe(item.id);
  });

  it("wrong-answer delete: causal = progress.review_items at the position of the caller's own tombstone (review finding 1)", async () => {
    // The delete removes the wrong answer's SR item — a due one feeds atRiskTopics / reviewQueueCount, so the session
    // must ask read-api for coverage of the tombstone (W4-R known-limit closed).
    const created = await call("POST", "/v1/wrong-answers", {
      subjectId: "matematik",
      topicId: "problemler",
      difficulty: "orta",
      mistakeReason: "w4r",
      correctReasoning: "w4r",
    });
    expect(created.status).toBe(200);
    const waId = String(created.json.id);
    const before = await readReviewItemStreamSequence(db.sql, userId);
    const res = await call("DELETE", `/v1/wrong-answers/${waId}`);
    expect(res.status).toBe(200);
    const after = await readReviewItemStreamSequence(db.sql, userId);
    expect(after).toBe(before + 1);
    expect(res.json).toEqual({ ok: true, causal: { stream: "progress.review_items", streamSequence: after } });
  });

  it("wrong-answer create: causal = progress.review_items at the position of the auto-created SR item's event", async () => {
    const before = await readReviewItemStreamSequence(db.sql, userId);
    const res = await call("POST", "/v1/wrong-answers", {
      subjectId: "matematik",
      topicId: "problemler",
      difficulty: "orta",
      mistakeReason: "w4r-create",
      correctReasoning: "w4r-create",
    });
    expect(res.status).toBe(200);
    const after = await readReviewItemStreamSequence(db.sql, userId);
    expect(after).toBe(before + 1);
    expect(res.json).toEqual({ id: expect.any(String), causal: { stream: "progress.review_items", streamSequence: after } });
  });

  it("a refused wrong-answer create (missing fields) carries no causal field and consumes no sequence", async () => {
    const before = await readReviewItemStreamSequence(db.sql, userId);
    const res = await call("POST", "/v1/wrong-answers", { subjectId: "matematik" });
    expect(res.status).toBe(400);
    expect(Object.prototype.hasOwnProperty.call(res.json, "causal")).toBe(false);
    expect(await readReviewItemStreamSequence(db.sql, userId)).toBe(before);
  });

  it("topic completion: causal = progress.review_items when it created the SR item; none when the item already existed", async () => {
    const topicId = "sozcukte-anlam";
    const before = await readReviewItemStreamSequence(db.sql, userId);
    const first = await call("POST", `/v1/progress/topics/${topicId}/complete`);
    expect(first.status).toBe(200);
    const after = await readReviewItemStreamSequence(db.sql, userId);
    expect(after).toBe(before + 1);
    expect(first.json).toEqual({
      topicId,
      isCompleted: true,
      srItemCreated: true,
      causal: { stream: "progress.review_items", streamSequence: after },
    });

    // The topic's SR item is already active: nothing emitted, so no position (and no sequence consumed).
    const second = await call("POST", `/v1/progress/topics/${topicId}/complete`);
    expect(second.status).toBe(200);
    expect(second.json).toEqual({ topicId, isCompleted: true, srItemCreated: false });
    expect(await readReviewItemStreamSequence(db.sql, userId)).toBe(after);
  });

  it("a refused wrong-answer delete (unknown id) carries no causal field and consumes no sequence", async () => {
    const before = await readReviewItemStreamSequence(db.sql, userId);
    const res = await call("DELETE", `/v1/wrong-answers/${randomUUID()}`);
    expect(res.status).toBe(404);
    expect(Object.prototype.hasOwnProperty.call(res.json, "causal")).toBe(false);
    expect(await readReviewItemStreamSequence(db.sql, userId)).toBe(before);
  });

  it("a refused review (unknown item) carries no causal field", async () => {
    const res = await call("POST", "/v1/reviews/submit", { srItemId: randomUUID(), result: "unuttum" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(Object.prototype.hasOwnProperty.call(res.json, "causal")).toBe(false);
  });
});
