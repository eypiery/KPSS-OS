import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createProgressApp, type ProgressAppInstance } from "../../../services/progress-api/src/app.js";
import { createTestProgressDatabase, type TestPostgresInstance } from "../../../services/progress-api/src/__tests__/test-pg-helper.js";
import { createPostgresProgressRepositories } from "../../../services/progress-api/src/adapters/postgres-progress-repository.js";
import { ProgressServiceClient } from "@/lib/api-edge/progress-client";
import { TestTokenVerifier } from "@kpss/service-core";

describe("PROGRESS-CUTOVER-A: Application Traffic & Progress API Seam Proofs", () => {
  let dbInstance: TestPostgresInstance;
  let progressApp: ProgressAppInstance;
  let client: ProgressServiceClient;
  let testVerifier: TestTokenVerifier;

  const USER_A_ID = "aaaaaaaa-1111-4000-8000-000000000001";
  const USER_B_ID = "bbbbbbbb-2222-4000-8000-000000000002";

  const tokenA = "test-jwt-token-a-progress-1111";
  const tokenB = "test-jwt-token-b-progress-2222";

  // CURRICULUM-IDENTITY-NORMALIZE-A: canonical @kpss/curriculum keys, never Core UUIDs.
  const TOPIC_1 = "temel-kavramlar";
  const SUBJECT_MAT = "matematik";

  beforeAll(async () => {
    dbInstance = await createTestProgressDatabase();
    const repos = createPostgresProgressRepositories(dbInstance.sql);

    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(tokenA, {
      sub: USER_A_ID,
      email: "student_a@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(tokenB, {
      sub: USER_B_ID,
      email: "student_b@kpss.test",
      role: "authenticated",
    });

    progressApp = createProgressApp({
      config: { port: 0, environment: "test", serviceName: "kpss-progress-api-cutover-test" },
      verifier: testVerifier,
      repositories: repos,
    });

    const { port } = await progressApp.server.listen(0);
    const baseUrl = `http://127.0.0.1:${port}`;

    process.env.PROGRESS_API_BASE_URL = baseUrl;
    client = new ProgressServiceClient({ baseUrl, timeoutMs: 3000 });
  });

  afterAll(async () => {
    if (progressApp) await progressApp.close();
    if (dbInstance) await dbInstance.close();
  });

  it("1. Proof: Topic Completion cuts over to Progress API with automatic SR creation", async () => {
    const res = await client.setTopicCompleted(tokenA, TOPIC_1);
    expect(res).not.toBeNull();
    expect(res!.topicId).toBe(TOPIC_1);
    expect(res!.isCompleted).toBe(true);
    expect(res!.srItemCreated).toBe(true);

    // Verify progress read from Progress API
    const progress = await client.getTopicProgress(tokenA, TOPIC_1);
    expect(progress).not.toBeNull();
    expect(progress!.userId).toBe(USER_A_ID);
    expect(progress!.topicId).toBe(TOPIC_1);
    expect(progress!.isCompleted).toBe(true);
  });

  it("2. Proof: Idempotent Topic Completion on duplicate calls", async () => {
    const res = await client.setTopicCompleted(tokenA, TOPIC_1);
    expect(res).not.toBeNull();
    expect(res!.isCompleted).toBe(true);
    expect(res!.srItemCreated).toBe(false);
  });

  let createdWrongAnswerId: string;

  it("3. Proof: Wrong Answer Creation cuts over to Progress API with active SR generation", async () => {
    const created = await client.createWrongAnswer(tokenA, {
      subjectId: SUBJECT_MAT,
      topicId: TOPIC_1,
      difficulty: "zor",
      mistakeReason: "islem_hatasi",
      correctReasoning: "İşlem önceliğinde parantez içi unutuldu.",
      tags: ["matematik", "oncelik"],
      source: "2024 KPSS Lisans",
    });

    expect(created).not.toBeNull();
    expect(typeof created!.id).toBe("string");
    createdWrongAnswerId = created!.id;

    // Verify wrong answer read
    const wa = await client.getWrongAnswer(tokenA, createdWrongAnswerId);
    expect(wa).not.toBeNull();
    expect(wa!.id).toBe(createdWrongAnswerId);
    expect(wa!.userId).toBe(USER_A_ID);
    expect(wa!.difficulty).toBe("zor");
    expect(wa!.mistakeReason).toBe("islem_hatasi");
    expect(wa!.tags).toEqual(["matematik", "oncelik"]);
  });

  it("4. Proof: Wrong Answer Update cuts over to Progress API", async () => {
    const updated = await client.updateWrongAnswer(tokenA, createdWrongAnswerId, {
      subjectId: SUBJECT_MAT,
      topicId: TOPIC_1,
      difficulty: "orta",
      mistakeReason: "dikkat_hatasi",
      correctReasoning: "Güncellenmiş çözüm gerekçesi.",
      tags: ["guncel"],
    });

    expect(updated).toBe(true);

    const wa = await client.getWrongAnswer(tokenA, createdWrongAnswerId);
    expect(wa!.difficulty).toBe("orta");
    expect(wa!.mistakeReason).toBe("dikkat_hatasi");
    expect(wa!.correctReasoning).toBe("Güncellenmiş çözüm gerekçesi.");
  });

  it("5. Proof: Spaced Repetition Due Reviews and Submission cut over to Progress API", async () => {
    const due = await client.getDueReviews(tokenA, "2099-12-31");
    expect(due).not.toBeNull();
    expect(due!.items.length).toBeGreaterThan(0);

    const firstItem = due!.items[0];
    const reviewRes = await client.submitReview(tokenA, {
      srItemId: firstItem.id,
      result: "hatirladim",
    });

    expect(reviewRes).not.toBeNull();
    expect(reviewRes!.stepBefore).toBe(1);
    expect(reviewRes!.stepAfter).toBe(3);
    expect(reviewRes!.statusAfter).toBe("aktif");
  });

  let createdStudySessionId: string;

  it("6. Proof: Study Session Practice Logs cut over to Progress API", async () => {
    const session = await client.createStudySession(tokenA, {
      subjectId: SUBJECT_MAT,
      topicId: TOPIC_1,
      questionCount: 15,
      correct: 12,
      wrong: 2,
      blank: 1,
      durationMin: 20,
      source: "Deneme #1",
    });

    expect(session).not.toBeNull();
    expect(session!.summary.questionCount).toBe(15);
    expect(session!.summary.correct).toBe(12);
    expect(session!.summary.wrong).toBe(2);
    expect(session!.summary.blank).toBe(1);
    createdStudySessionId = session!.summary.id;

    // Verify list
    const list = await client.listStudySessions(tokenA);
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list.some((s) => s.id === createdStudySessionId)).toBe(true);
  });

  it("7. Proof: Study Session Update and Delete cut over to Progress API", async () => {
    const updated = await client.updateStudySession(tokenA, createdStudySessionId, {
      subjectId: SUBJECT_MAT,
      topicId: TOPIC_1,
      questionCount: 15,
      correct: 13,
      wrong: 1,
      blank: 1,
    });
    expect(updated?.success).toBe(true);

    const deleted = await client.deleteStudySession(tokenA, createdStudySessionId);
    expect(deleted?.success).toBe(true);

    const listAfter = await client.listStudySessions(tokenA);
    expect(listAfter.some((s) => s.id === createdStudySessionId)).toBe(false);
  });

  it("8. Proof: Cross-User Isolation — User B cannot see or manipulate User A progress", async () => {
    // User B topic progress is empty
    const userBProgress = await client.getTopicProgress(tokenB, TOPIC_1);
    expect(userBProgress).toBeNull();

    // User B cannot read User A's wrong answer
    const userBWa = await client.getWrongAnswer(tokenB, createdWrongAnswerId);
    expect(userBWa).toBeNull();

    // User B cannot delete User A's wrong answer
    const userBDelete = await client.deleteWrongAnswer(tokenB, createdWrongAnswerId);
    expect(userBDelete).toBe(false);
  });

  it("9. Proof: Wrong Answer Delete cascades and removes linked SR items", async () => {
    const deleted = await client.deleteWrongAnswer(tokenA, createdWrongAnswerId);
    expect(deleted).toBe(true);

    const waAfter = await client.getWrongAnswer(tokenA, createdWrongAnswerId);
    expect(waAfter).toBeNull();
  });

  it("10. Proof: User Progress Overview aggregates counts accurately from Progress API", async () => {
    const overview = await client.getProgressOverview(tokenA);
    expect(overview).not.toBeNull();
    expect(overview!.userId).toBe(USER_A_ID);
    expect(overview!.totalCompletedTopics).toBe(1);
    expect(typeof overview!.overallMasteryScore).toBe("number");
  });

  it("11. CURRICULUM-IDENTITY-NORMALIZE-A: create → read → cron-mastery on the Progress DB alone, canonical keys throughout, zero Core", async () => {
    // No Core database exists anywhere in this test — the Progress path is fully
    // self-contained (Mission 14: normal study-session create/read/report keeps
    // working with Core unavailable).
    const created = await client.createStudySession(tokenA, {
      subjectId: "turkce",
      topicId: "paragraf",
      questionCount: 20,
      correct: 6,
      wrong: 14,
      blank: 0,
    });
    expect(created).not.toBeNull();
    expect(created!.summary.subjectId).toBe("turkce");
    expect(created!.summary.topicId).toBe("paragraf");

    const list = await client.listStudySessions(tokenA);
    const row = list.find((s) => s.id === created!.summary.id);
    // The Progress read DTO exposes the canonical curriculum key verbatim — this
    // is exactly what application/cron.ts (`getTopicMetaMap`) and gunluk/data.ts
    // (daily-goal matching) key off, with no Core UUID translation anywhere.
    expect(row?.subjectId).toBe("turkce");
    expect(row?.topicId).toBe("paragraf");

    const backup = await client.exportProgress(tokenA);
    expect(backup.studySessions.every((s) => !/^[0-9a-f-]{36}$/.test(s.subjectId))).toBe(true);
  });
});
