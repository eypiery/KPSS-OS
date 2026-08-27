import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createExamsApp, type ExamsAppInstance } from "../../services/exams-api/src/app.js";
import { InMemoryExamsRepository } from "../../services/exams-api/src/adapters/in-memory-exams-adapter.js";
import { TestTokenVerifier } from "@kpss/service-core";
import { ExamsServiceClient } from "../lib/api-edge/exams-client.js";

describe("EXAMS-CUTOVER-A: Application Exams Traffic Cutover & Integration Proofs", () => {
  let app: ExamsAppInstance;
  let inMemoryRepo: InMemoryExamsRepository;
  let testVerifier: TestTokenVerifier;
  let client: ExamsServiceClient;

  const USER_A_ID = "11111111-aaaa-4000-8000-000000000001";
  const USER_B_ID = "22222222-bbbb-4000-8000-000000000002";

  const tokenA = "test-jwt-token-user-a-111";
  const tokenB = "test-jwt-token-user-b-222";

  const SUBJECT_TURKCE_ID = "33333333-3333-4000-8000-000000000001";
  const SUBJECT_MATEMATIK_ID = "33333333-3333-4000-8000-000000000002";
  const TOPIC_PARAGRAF_ID = "44444444-4444-4000-8000-000000000001";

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

    inMemoryRepo = new InMemoryExamsRepository();

    app = createExamsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-exams-api-cutover-test",
      },
      verifier: testVerifier,
      repository: inMemoryRepo,
    });

    const { port } = await app.server.listen(0);
    client = new ExamsServiceClient({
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

  it("1. Proof: ExamsServiceClient interacts cleanly with Standalone Exams API", async () => {
    const meta = await client.getMeta();
    expect(meta).not.toBeNull();
    expect(meta!.service).toBe("kpss-exams-api");
    expect(meta!.capabilities.examsCrud).toBe(true);
    expect(meta!.capabilities.netCalculation).toBe(true);
  });

  it("2. Proof: Create exam writes directly to Exams API; net scores are server-authoritative", async () => {
    const createResult = await client.createExam(tokenA, {
      date: "2026-08-27",
      name: "TG-1 Genel Yetenek",
      type: "gy_brans",
      totalQuestions: 60,
      subjectResults: [
        {
          subjectId: SUBJECT_TURKCE_ID,
          correct: 25,
          wrong: 4, // 25 - (4 / 4) = 24.0 net
          blank: 1,
        },
      ],
      topicResults: [
        {
          topicId: TOPIC_PARAGRAF_ID,
          correctCount: 15,
          wrongCount: 2,
          blankCount: 1,
        },
      ],
    });

    expect(createResult).not.toBeNull();
    expect(createResult!.id).toBeDefined();

    // Verify stored exam
    const exam = await client.getExam(tokenA, createResult!.id);
    expect(exam).not.toBeNull();
    expect(exam!.userId).toBe(USER_A_ID);
    expect(exam!.name).toBe("TG-1 Genel Yetenek");
    expect(exam!.subjectResults[0].net).toBe(24.0);
    expect(exam!.topicResults[0].correctCount).toBe(15);
  });

  it("3. Proof: List exams returns aggregated total net and subject breakdown", async () => {
    await client.createExam(tokenA, {
      date: "2026-08-10",
      name: "İlk Deneme",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [
        { subjectId: SUBJECT_TURKCE_ID, correct: 20, wrong: 4, blank: 6 }, // 19 net
        { subjectId: SUBJECT_MATEMATIK_ID, correct: 15, wrong: 4, blank: 11 }, // 14 net -> total 33 net
      ],
    });

    await client.createExam(tokenA, {
      date: "2026-08-20",
      name: "İkinci Deneme",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [
        { subjectId: SUBJECT_TURKCE_ID, correct: 28, wrong: 0, blank: 2 }, // 28 net
        { subjectId: SUBJECT_MATEMATIK_ID, correct: 22, wrong: 0, blank: 8 }, // 22 net -> total 50 net
      ],
    });

    const list = await client.listExams(tokenA);
    expect(list).not.toBeNull();
    expect(list!.totalCount).toBe(2);
    expect(list!.items[0].name).toBe("İkinci Deneme");
    expect(list!.items[0].totalNet).toBe(50);
    expect(list!.items[1].name).toBe("İlk Deneme");
    expect(list!.items[1].totalNet).toBe(33);
  });

  it("4. Proof: Update exam atomically updates exam and recalculates net scores", async () => {
    const created = await client.createExam(tokenA, {
      name: "Düzeltilecek Deneme",
      type: "gy_brans",
      totalQuestions: 60,
      subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: 10, wrong: 10, blank: 10 }], // 7.5 net
    });

    const success = await client.updateExam(tokenA, created!.id, {
      name: "Düzeltilmiş Deneme",
      type: "gy_brans",
      totalQuestions: 60,
      subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: 20, wrong: 0, blank: 10 }], // 20 net
    });

    expect(success).toBe(true);

    const updated = await client.getExam(tokenA, created!.id);
    expect(updated!.name).toBe("Düzeltilmiş Deneme");
    expect(updated!.subjectResults[0].net).toBe(20.0);
  });

  it("5. Proof: Delete exam removes the exam and child results", async () => {
    const created = await client.createExam(tokenA, {
      name: "Silinecek Deneme",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: 20, wrong: 0, blank: 10 }],
    });

    const success = await client.deleteExam(tokenA, created!.id);
    expect(success).toBe(true);

    const check = await client.getExam(tokenA, created!.id);
    expect(check).toBeNull();
  });

  it("6. Proof: Cross-User Isolation — User B cannot read, update, or delete User A exam", async () => {
    const created = await client.createExam(tokenA, {
      name: "User A Gizli Deneme",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: 30, wrong: 0, blank: 0 }],
    });

    // User B read attempt -> 404 (null)
    const read = await client.getExam(tokenB, created!.id);
    expect(read).toBeNull();

    // User B update attempt -> false
    const update = await client.updateExam(tokenB, created!.id, {
      name: "Hack",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: 0, wrong: 30, blank: 0 }],
    });
    expect(update).toBe(false);

    // User B delete attempt -> false
    const del = await client.deleteExam(tokenB, created!.id);
    expect(del).toBe(false);

    // Verify User A exam is intact
    const original = await client.getExam(tokenA, created!.id);
    expect(original).not.toBeNull();
    expect(original!.name).toBe("User A Gizli Deneme");
  });

  it("7. Proof: Graceful degradation when Exams API is unreachable", async () => {
    const unreachableClient = new ExamsServiceClient({
      baseUrl: "http://127.0.0.1:59999", // closed port
      timeoutMs: 300,
    });

    const list = await unreachableClient.listExams(tokenA);
    expect(list).toBeNull();

    const exam = await unreachableClient.getExam(tokenA, "any-id");
    expect(exam).toBeNull();

    const created = await unreachableClient.createExam(tokenA, {
      name: "Test",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: 10, wrong: 0, blank: 0 }],
    });
    expect(created).toBeNull();

    const updated = await unreachableClient.updateExam(tokenA, "any-id", {
      name: "Test",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: 10, wrong: 0, blank: 0 }],
    });
    expect(updated).toBe(false);

    const deleted = await unreachableClient.deleteExam(tokenA, "any-id");
    expect(deleted).toBe(false);
  });
});
