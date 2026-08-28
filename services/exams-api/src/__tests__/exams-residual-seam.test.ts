import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import type { ExamsBackupDto } from "@kpss/contracts";
import { createExamsApp, type ExamsAppInstance } from "../app.js";
import { createPostgresExamsRepository, PostgresExamsRepository } from "../adapters/postgres-exams-repository.js";
import { createTestExamsDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { ExamsServiceClient } from "../../../../src/lib/api-edge/exams-client.js";

/**
 * EXAMS-RESIDUAL-SERVICE-SEAM-A — the backend seams that let a later coordinated
 * phase remove every residual Core Exam read/write: user export / import, the
 * dashboard-trend + report-index read (reuses GET /v1/exams), the AI Coach
 * context read, and the nightly-cron R2/R3 trend inputs. All against the
 * dedicated Exams PostgreSQL; every internal route fails closed on the secret.
 */

const SERVICE_SECRET = "exams-residual-seam-secret";
const USER_A = "a1a1a1a1-1111-4000-8000-0000000000a1";
const USER_B = "b2b2b2b2-2222-4000-8000-0000000000b2";
const TOKEN_A = "jwt-exams-seam-a";
const TOKEN_B = "jwt-exams-seam-b";
const SUBJECT_TR = "33333333-3333-4000-8000-000000000001";
const SUBJECT_MAT = "33333333-3333-4000-8000-000000000002";
const TOPIC_1 = "55555555-5555-4000-8000-000000000001";

let db: TestPostgresInstance;
let repo: PostgresExamsRepository;
let app: ExamsAppInstance;
let baseUrl: string;
let client: ExamsServiceClient;

function seedGenelDeneme(
  userId: string,
  date: string,
  nets: { subjectId: string; correct: number; wrong: number }[],
) {
  return repo.createExam(userId, {
    date,
    name: `Deneme ${date}`,
    type: "genel_deneme",
    totalQuestions: 120,
    subjectResults: nets.map((n) => ({ subjectId: n.subjectId, correct: n.correct, wrong: n.wrong, blank: 0 })),
  });
}

beforeAll(async () => {
  db = await createTestExamsDatabase();
  repo = createPostgresExamsRepository(db.sql);

  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN_A, { sub: USER_A, email: "a@kpss.test", role: "authenticated" });
  verifier.registerMockToken(TOKEN_B, { sub: USER_B, email: "b@kpss.test", role: "authenticated" });

  app = createExamsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-exams-seam-test", serviceSecret: SERVICE_SECRET },
    verifier,
    sql: db.sql,
  });
  const { port } = await app.server.listen(0);
  baseUrl = `http://127.0.0.1:${port}`;
  client = new ExamsServiceClient({ baseUrl, timeoutMs: 4000, serviceSecret: SERVICE_SECRET });
});

afterAll(async () => {
  if (app) await app.close();
  if (db) await db.close();
});

afterEach(async () => {
  await db.sql`DELETE FROM exam_topic_results WHERE user_id IN (${USER_A}, ${USER_B})`;
  await db.sql`DELETE FROM exam_subject_results WHERE user_id IN (${USER_A}, ${USER_B})`;
  await db.sql`DELETE FROM exams WHERE user_id IN (${USER_A}, ${USER_B})`;
});

describe("EXAMS-RESIDUAL-SERVICE-SEAM-A", () => {
  it("export returns only the caller's slice, ids preserved, with bidirectional cross-user isolation", async () => {
    const a = await repo.createExam(USER_A, {
      date: "2026-08-20",
      name: "A denemesi",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TR, correct: 20, wrong: 4, blank: 6 }],
      topicResults: [{ topicId: TOPIC_1, correctCount: 10, wrongCount: 2, blankCount: 1 }],
    });
    const b = await repo.createExam(USER_B, {
      date: "2026-08-21",
      name: "B denemesi",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TR, correct: 10, wrong: 0, blank: 20 }],
      topicResults: [{ topicId: TOPIC_1, correctCount: 5, wrongCount: 1, blankCount: 0 }],
    });

    const backupA = await client.exportBackup(TOKEN_A);
    expect(backupA.userId).toBe(USER_A);
    expect(backupA.exams).toHaveLength(1);
    expect(backupA.exams[0].id).toBe(a.id);
    expect(backupA.exams.every((e) => e.userId === USER_A)).toBe(true);
    expect(backupA.examSubjectResults).toHaveLength(1);
    expect(backupA.examSubjectResults[0].examId).toBe(a.id);
    expect(backupA.examSubjectResults[0].net).toBe(19); // 20 - 4/4
    expect(backupA.examTopicResults).toHaveLength(1);
    expect(backupA.examTopicResults[0].examId).toBe(a.id);
    expect(backupA.examTopicResults[0].topicId).toBe(TOPIC_1);
    expect(backupA.examTopicResults[0].correctCount).toBe(10);
    // User A export has ZERO User B data
    expect(backupA.exams.some((e) => e.userId === USER_B || e.id === b.id)).toBe(false);
    expect(backupA.examSubjectResults.some((s) => s.userId === USER_B || s.examId === b.id)).toBe(false);
    expect(backupA.examTopicResults.some((t) => t.userId === USER_B || t.examId === b.id)).toBe(false);

    const backupB = await client.exportBackup(TOKEN_B);
    expect(backupB.userId).toBe(USER_B);
    expect(backupB.exams).toHaveLength(1);
    expect(backupB.exams[0].id).toBe(b.id);
    expect(backupB.exams.every((e) => e.userId === USER_B)).toBe(true);
    expect(backupB.examSubjectResults).toHaveLength(1);
    expect(backupB.examSubjectResults[0].examId).toBe(b.id);
    expect(backupB.examSubjectResults[0].net).toBe(10);
    expect(backupB.examTopicResults).toHaveLength(1);
    expect(backupB.examTopicResults[0].examId).toBe(b.id);
    expect(backupB.examTopicResults[0].topicId).toBe(TOPIC_1);
    expect(backupB.examTopicResults[0].correctCount).toBe(5);
    // User B export has ZERO User A data
    expect(backupB.exams.some((e) => e.userId === USER_A || e.id === a.id)).toBe(false);
    expect(backupB.examSubjectResults.some((s) => s.userId === USER_A || s.examId === a.id)).toBe(false);
    expect(backupB.examTopicResults.some((t) => t.userId === USER_A || t.examId === a.id)).toBe(false);
  });

  it("import round-trips the full slice, re-owned to the caller, backup userId ignored", async () => {
    await repo.createExam(USER_A, {
      date: "2026-08-15",
      name: "Orijinal",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TR, correct: 25, wrong: 8, blank: 7 }],
      topicResults: [{ topicId: TOPIC_1, correctCount: 12, wrongCount: 3, blankCount: 0 }],
    });
    const backup = await client.exportBackup(TOKEN_A);

    const hostile: ExamsBackupDto = {
      ...backup,
      exams: backup.exams.map((e) => ({ ...e, userId: USER_B })),
      examSubjectResults: backup.examSubjectResults.map((r) => ({ ...r, userId: USER_B })),
      examTopicResults: backup.examTopicResults.map((r) => ({ ...r, userId: USER_B })),
    };

    await db.sql`DELETE FROM exams WHERE user_id = ${USER_A}`;
    const res = await client.importBackup(TOKEN_A, hostile);
    expect(res).toEqual({ success: true, counts: { exams: 1, examSubjectResults: 1, examTopicResults: 1 } });

    const restored = await client.exportBackup(TOKEN_A);
    expect(restored.exams).toHaveLength(1);
    expect(restored.exams[0].id).toBe(backup.exams[0].id);
    expect(restored.exams[0].userId).toBe(USER_A);
    expect(restored.exams[0].name).toBe("Orijinal");
    expect(restored.examSubjectResults[0].userId).toBe(USER_A);
    expect(restored.examSubjectResults[0].net).toBe(23); // 25 - 8/4
    expect(restored.examTopicResults[0].userId).toBe(USER_A);
    expect((await client.exportBackup(TOKEN_B)).exams).toHaveLength(0);
  });

  it("an invalid import row rolls the whole Exams slice back (one DB transaction)", async () => {
    await repo.createExam(USER_A, {
      date: "2026-08-10",
      name: "Kalıcı deneme",
      type: "genel_deneme",
      totalQuestions: 60,
      subjectResults: [{ subjectId: SUBJECT_TR, correct: 5, wrong: 0, blank: 0 }],
    });

    const okExamId = randomUUID();
    const badImport = {
      exams: [
        {
          id: okExamId,
          date: "2026-08-01",
          name: "OK",
          type: "genel_deneme" as const,
          durationMin: null,
          totalQuestions: 40,
          publisher: null,
          note: null,
        },
      ],
      // Subject result references an exam id that is NOT in the payload -> FK violation
      // mid-transaction, AFTER the "OK" exam row was inserted.
      examSubjectResults: [
        {
          id: randomUUID(),
          examId: randomUUID(),
          subjectId: SUBJECT_TR,
          correct: 10,
          wrong: 0,
          blank: 0,
        },
      ],
      examTopicResults: [],
    };

    await expect(client.importBackup(TOKEN_A, badImport)).rejects.toThrow();

    const after = await client.exportBackup(TOKEN_A);
    expect(after.exams.map((e) => e.name)).toEqual(["Kalıcı deneme"]);
  });

  it("dashboard trend + report index reuse GET /v1/exams (ordered, totalNet, id/name/date)", async () => {
    await seedGenelDeneme(USER_A, "2026-08-01", [{ subjectId: SUBJECT_TR, correct: 20, wrong: 0 }]); // 20
    await seedGenelDeneme(USER_A, "2026-08-05", [
      { subjectId: SUBJECT_TR, correct: 28, wrong: 0 },
      { subjectId: SUBJECT_MAT, correct: 22, wrong: 0 },
    ]); // 50

    const list = await client.listExams(TOKEN_A, { limit: 2 });
    expect(list!.items[0].totalNet).toBe(50); // newest first
    expect(list!.items[1].totalNet).toBe(20);
    expect(list!.items.every((e) => e.id && e.name && e.date)).toBe(true);

    const all = await client.listExams(TOKEN_A, { limit: 500 });
    expect(all!.totalCount).toBe(2);
  });

  it("AI context recent-exams — system read, newest first, total net + duration", async () => {
    await repo.createExam(USER_A, {
      date: "2026-07-01",
      name: "Eski",
      type: "gy_brans",
      durationMin: 75,
      totalQuestions: 40,
      subjectResults: [{ subjectId: SUBJECT_TR, correct: 10, wrong: 4, blank: 0 }],
    });
    await repo.createExam(USER_A, {
      date: "2026-07-10",
      name: "Yeni",
      type: "genel_deneme",
      durationMin: 130,
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TR, correct: 30, wrong: 0, blank: 0 }],
    });

    const ctx = await client.systemGetAiContext(USER_A, 5);
    expect(ctx.recentExams.map((e) => e.name)).toEqual(["Yeni", "Eski"]);
    expect(ctx.recentExams[0]).toMatchObject({ totalNet: 30, durationMin: 130 });
    expect(ctx.recentExams[1]).toMatchObject({ totalNet: 9, durationMin: 75 }); // 10 - 4/4
  });

  it("cron R2/R3 trend inputs — 3 most-recent genel_deneme nets per subject, chronological", async () => {
    await seedGenelDeneme(USER_A, "2026-06-01", [{ subjectId: SUBJECT_TR, correct: 30, wrong: 0 }]); // 30
    await seedGenelDeneme(USER_A, "2026-06-08", [{ subjectId: SUBJECT_TR, correct: 25, wrong: 0 }]); // 25
    await seedGenelDeneme(USER_A, "2026-06-15", [{ subjectId: SUBJECT_TR, correct: 20, wrong: 0 }]); // 20
    const latest = await seedGenelDeneme(USER_A, "2026-06-22", [{ subjectId: SUBJECT_TR, correct: 18, wrong: 0 }]); // 18
    await repo.createExam(USER_A, {
      date: "2026-06-25",
      name: "Branş (sayılmamalı)",
      type: "gy_brans",
      totalQuestions: 40,
      subjectResults: [{ subjectId: SUBJECT_TR, correct: 5, wrong: 0, blank: 0 }],
    });
    // A second subject with only 2 genel_deneme results -> excluded (< 3).
    await seedGenelDeneme(USER_A, "2026-06-15", [{ subjectId: SUBJECT_MAT, correct: 10, wrong: 0 }]);
    await seedGenelDeneme(USER_A, "2026-06-22", [{ subjectId: SUBJECT_MAT, correct: 12, wrong: 0 }]);

    const res = await client.systemGetTrendInputs(USER_A);
    expect(res.subjects).toHaveLength(1);
    expect(res.subjects[0].subjectId).toBe(SUBJECT_TR);
    expect(res.subjects[0].lastThreeNetsChronological).toEqual([25, 20, 18]); // last 3, oldest -> newest
    expect(res.subjects[0].latestExamId).toBe(latest.id);
  });

  it("internal routes are fail-closed: missing / wrong secret / JWT-only all rejected", async () => {
    await seedGenelDeneme(USER_A, "2026-05-01", [{ subjectId: SUBJECT_TR, correct: 1, wrong: 0 }]);

    for (const path of ["/v1/internal/exams/trend-inputs", "/v1/internal/exams/ai-context"]) {
      expect((await fetch(`${baseUrl}${path}?userId=${USER_A}`)).status).toBe(403);
      expect(
        (await fetch(`${baseUrl}${path}?userId=${USER_A}`, { headers: { "x-service-auth": "wrong" } })).status,
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}${path}?userId=${USER_A}`, { headers: { Authorization: `Bearer ${TOKEN_A}` } }))
          .status,
      ).toBe(403);
      expect(
        (await fetch(`${baseUrl}${path}?userId=${USER_A}`, { headers: { "x-service-auth": SERVICE_SECRET } }))
          .status,
      ).toBe(200);
    }
  });

  it("export/import survive repository + client recreation (persistence is in the Exams DB)", async () => {
    await repo.createExam(USER_A, {
      date: "2026-04-01",
      name: "Kalıcılık denemesi",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TR, correct: 15, wrong: 0, blank: 0 }],
    });

    const freshRepo = new PostgresExamsRepository(db.sql);
    const freshClient = new ExamsServiceClient({ baseUrl, serviceSecret: SERVICE_SECRET });

    expect((await freshRepo.exportBackup(USER_A)).exams).toHaveLength(1);
    expect((await freshClient.exportBackup(TOKEN_A)).exams[0].name).toBe("Kalıcılık denemesi");
  });
});
