/**
 * @fileoverview W4-R — the Exams command routes report the causal position of their write
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R"; PLATFORM_ARCHITECTURE §R6).
 *
 * Against the real PostgreSQL repository (embedded PGlite under `npm test`): exam create / update / delete return,
 * additively, `causal: { stream: "assessment.exams", streamSequence }` — the `aggregateVersion` of the LAST
 * `assessment.exam.changed` event the transaction committed (= the learner stream position right after the write). A
 * refused write carries no `causal` field and consumes no sequence. Synthetic learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CreateExamRequest } from "@kpss/contracts";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestExamsDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresExamsRepository } from "../adapters/postgres-exams-repository.js";
import { createExamsApp, type ExamsAppInstance } from "../app.js";
import { readExamsStreamSequence } from "../events/exams-stream.js";

const TOKEN = "w4r-exams-jwt";

let db: TestPostgresInstance;
let app: ExamsAppInstance;
let base: string;
let userId: string;

const EXAM: CreateExamRequest = {
  date: "2026-08-10",
  name: "Deneme",
  publisher: null,
  type: "genel_deneme",
  durationMin: 130,
  totalQuestions: 120,
  note: null,
  subjectResults: [{ subjectId: "turkce", correct: 10, wrong: 4, blank: 1 }],
  topicResults: [],
};

async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

beforeAll(async () => {
  db = await createTestExamsDatabase();
  userId = randomUUID();
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN, { sub: userId, role: "authenticated" });
  app = createExamsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-exams-w4r-causal" },
    verifier,
    repository: new PostgresExamsRepository(db.sql),
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

describe("W4-R — Exams command responses carry the causal position", () => {
  it("create / update / delete: causal = assessment.exams at the stream position after each write", async () => {
    const s0 = await readExamsStreamSequence(db.sql, userId);

    const created = await call("POST", "/v1/exams", EXAM);
    expect(created.status).toBe(200);
    const s1 = await readExamsStreamSequence(db.sql, userId);
    expect(s1).toBe(s0 + 1);
    expect(created.json).toEqual({ id: created.json.id, causal: { stream: "assessment.exams", streamSequence: s1 } });
    const id = String(created.json.id);

    const updated = await call("PUT", `/v1/exams/${id}`, { ...EXAM, name: "Deneme 2" });
    expect(updated.status).toBe(200);
    const s2 = await readExamsStreamSequence(db.sql, userId);
    expect(s2).toBe(s1 + 1);
    expect(updated.json).toEqual({ success: true, causal: { stream: "assessment.exams", streamSequence: s2 } });

    const deleted = await call("DELETE", `/v1/exams/${id}`);
    expect(deleted.status).toBe(200);
    const s3 = await readExamsStreamSequence(db.sql, userId);
    expect(s3).toBe(s2 + 1);
    expect(deleted.json).toEqual({ success: true, causal: { stream: "assessment.exams", streamSequence: s3 } });
  });

  it("a refused write (the exam is gone) carries no causal field and consumes no sequence", async () => {
    const before = await readExamsStreamSequence(db.sql, userId);
    const res = await call("DELETE", `/v1/exams/${randomUUID()}`);
    expect(res.status).toBe(404);
    expect(Object.prototype.hasOwnProperty.call(res.json, "causal")).toBe(false);
    expect(await readExamsStreamSequence(db.sql, userId)).toBe(before);
  });
});
