import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { getIstanbulDate } from "../../services/progress-api/src/domain/istanbul-clock.js";
import { createProgressApp, type ProgressAppInstance } from "../../services/progress-api/src/app.js";
import { InMemoryProgressRepository } from "../../services/progress-api/src/adapters/in-memory-progress-repository.js";
import { TestTokenVerifier } from "@kpss/service-core";
import { ProgressServiceClient } from "../lib/api-edge/progress-client.js";

describe("PROGRESS-PLANNER-CONSISTENCY-FIX-A: Progress ↔ Planner Consistency & Regression Proofs", () => {
  let app: ProgressAppInstance;
  let inMemoryRepo: InMemoryProgressRepository;
  let testVerifier: TestTokenVerifier;
  let client: ProgressServiceClient;

  const USER_A_ID = "11111111-aaaa-4000-8000-000000000001";
  const USER_B_ID = "22222222-bbbb-4000-8000-000000000002";

  const tokenA = "test-jwt-token-progress-user-a";
  const tokenB = "test-jwt-token-progress-user-b";

  // CURRICULUM-IDENTITY-NORMALIZE-A: canonical @kpss/curriculum keys, not UUIDs.
  const SUBJECT_ID = "matematik";
  const TOPIC_ID = "temel-kavramlar";
  const TASK_1_ID = "55555555-5555-4000-8000-000000000001";
  const TASK_2_ID = "55555555-5555-4000-8000-000000000002";

  beforeAll(async () => {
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

    inMemoryRepo = new InMemoryProgressRepository();

    app = createProgressApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-progress-compat-test",
      },
      verifier: testVerifier,
      repositories: {
        progress: inMemoryRepo,
        wrongAnswers: inMemoryRepo,
        sr: inMemoryRepo,
        studySessions: inMemoryRepo,
        system: inMemoryRepo,
        backup: inMemoryRepo,
      },


    });

    const { port } = await app.server.listen(0);
    client = new ProgressServiceClient({
      baseUrl: `http://127.0.0.1:${port}`,
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    inMemoryRepo.clear();
  });

  it("1. Proof: Europe/Istanbul Clock correctly handles midnight TRT boundary (00:30 TRT)", () => {
    // 00:30 Istanbul time on August 27, 2026 is 21:30 UTC on August 26, 2026
    const utcMidnightPast = new Date("2026-08-26T21:30:00.000Z");
    const istanbulDate = getIstanbulDate(utcMidnightPast);
    expect(istanbulDate).toBe("2026-08-27");

    // 23:59 Istanbul time on August 26, 2026 is 20:59 UTC on August 26, 2026
    const utcBeforeMidnight = new Date("2026-08-26T20:59:00.000Z");
    const istanbulDateBefore = getIstanbulDate(utcBeforeMidnight);
    expect(istanbulDateBefore).toBe("2026-08-26");
  });

  it("2. Proof: CREATE study session returns impact envelope with affectedTaskIds and affectedDates", async () => {
    const res = await client.createStudySession(tokenA, {
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      taskId: TASK_1_ID,
      questionCount: 20,
      correct: 16,
      wrong: 4,
      blank: 0,
      date: "2026-08-27",
    });

    expect(res).not.toBeNull();
    expect(res!.summary.id).toBeDefined();
    expect(res!.summary.questionCount).toBe(20);
    expect(res!.impact.affectedTaskIds).toEqual([TASK_1_ID]);
    expect(res!.impact.affectedDates).toEqual(["2026-08-27"]);
  });

  it("3. Proof: getTaskQuestionCount accurately sums questions for a taskId", async () => {
    // First session: 15 questions
    await client.createStudySession(tokenA, {
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      taskId: TASK_1_ID,
      questionCount: 15,
      correct: 12,
      wrong: 3,
      blank: 0,
    });

    // Second session for same task: 15 questions
    await client.createStudySession(tokenA, {
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      taskId: TASK_1_ID,
      questionCount: 15,
      correct: 15,
      wrong: 0,
      blank: 0,
    });

    const totalQuestions = await client.getTaskQuestionCount(tokenA, TASK_1_ID);
    expect(totalQuestions).toBe(30);
  });

  it("4. Proof: UPDATE study session returns both old and new taskIds and dates in impact", async () => {
    const created = await client.createStudySession(tokenA, {
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      taskId: TASK_1_ID,
      questionCount: 20,
      correct: 15,
      wrong: 5,
      blank: 0,
      date: "2026-08-26",
    });

    // Update to new taskId and new date
    const updated = await client.updateStudySession(tokenA, created!.summary.id, {
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      taskId: TASK_2_ID,
      questionCount: 25,
      correct: 20,
      wrong: 5,
      blank: 0,
    });

    expect(updated).not.toBeNull();
    expect(updated!.success).toBe(true);
    // Both old TASK_1_ID and new TASK_2_ID are in impact
    expect(updated!.impact.affectedTaskIds).toContain(TASK_1_ID);
    expect(updated!.impact.affectedTaskIds).toContain(TASK_2_ID);
    expect(updated!.impact.affectedDates).toContain("2026-08-26");
  });

  it("5. Proof: DELETE study session returns old taskId and date in impact", async () => {
    const created = await client.createStudySession(tokenA, {
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      taskId: TASK_1_ID,
      questionCount: 20,
      correct: 15,
      wrong: 5,
      blank: 0,
      date: "2026-08-27",
    });

    const deleted = await client.deleteStudySession(tokenA, created!.summary.id);
    expect(deleted).not.toBeNull();
    expect(deleted!.success).toBe(true);
    expect(deleted!.impact.affectedTaskIds).toEqual([TASK_1_ID]);
    expect(deleted!.impact.affectedDates).toEqual(["2026-08-27"]);

    // Task question count drops back to 0
    const countAfter = await client.getTaskQuestionCount(tokenA, TASK_1_ID);
    expect(countAfter).toBe(0);
  });

  it("6. Proof: Cross-User Isolation — User B cannot see User A's task count or mutate User A's session", async () => {
    const created = await client.createStudySession(tokenA, {
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      taskId: TASK_1_ID,
      questionCount: 50,
      correct: 40,
      wrong: 10,
      blank: 0,
    });

    // User B querying task count sees 0 (scoped by user_id)
    const countForB = await client.getTaskQuestionCount(tokenB, TASK_1_ID);
    expect(countForB).toBe(0);

    // User B update attempt fails
    const updateForB = await client.updateStudySession(tokenB, created!.summary.id, {
      subjectId: SUBJECT_ID,
      topicId: TOPIC_ID,
      questionCount: 10,
      correct: 10,
      wrong: 0,
      blank: 0,
    });
    expect(updateForB).toBeNull();

    // User B delete attempt fails
    const deleteForB = await client.deleteStudySession(tokenB, created!.summary.id);
    expect(deleteForB).toBeNull();
  });
});
