import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createExamsApp, type ExamsAppInstance } from "../app.js";
import { InMemoryExamsRepository } from "../adapters/in-memory-exams-adapter.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type { ExamDto, ExamListResponse, ExamsMetaDto } from "@kpss/contracts";

describe("EXAMS-SERVICE-EXTRACT-A: Practice Exams API Independent Tests", () => {
  let app: ExamsAppInstance;
  let inMemoryRepo: InMemoryExamsRepository;
  let testVerifier: TestTokenVerifier;
  let baseUrl: string;

  const USER_A_ID = "11111111-aaaa-4000-8000-000000000001";
  const USER_B_ID = "22222222-bbbb-4000-8000-000000000002";

  const tokenA = "test-jwt-token-exams-user-a-111";
  const tokenB = "test-jwt-token-exams-user-b-222";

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
        serviceName: "kpss-exams-api-test",
      },
      verifier: testVerifier,
      repository: inMemoryRepo,
    });

    const { port } = await app.server.listen(0);
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    inMemoryRepo.clear();
  });

  it("1. Health & Meta endpoints work properly", async () => {
    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe("ok");
    expect(healthJson.service).toBe("exams-api");

    const liveRes = await fetch(`${baseUrl}/health/live`);
    expect(liveRes.status).toBe(200);

    const readyRes = await fetch(`${baseUrl}/health/ready`);
    expect(readyRes.status).toBe(200);

    const metaRes = await fetch(`${baseUrl}/v1/meta`);
    expect(metaRes.status).toBe(200);
    const metaJson = (await metaRes.json()) as ExamsMetaDto;
    expect(metaJson.service).toBe("kpss-exams-api");
    expect(metaJson.capabilities.examsCrud).toBe(true);
    expect(metaJson.capabilities.netCalculation).toBe(true);
  });

  it("2. Protected endpoints reject unauthenticated requests", async () => {
    const listRes = await fetch(`${baseUrl}/v1/exams`);
    expect(listRes.status).toBe(401);

    const postRes = await fetch(`${baseUrl}/v1/exams`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "TG-1", type: "genel_deneme", totalQuestions: 120, subjectResults: [] }),
    });
    expect(postRes.status).toBe(401);
  });

  it("3. User A can create a practice exam with subject and topic results; net formula is exact", async () => {
    const postRes = await fetch(`${baseUrl}/v1/exams`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        date: "2026-08-27",
        name: "Yediiklim TG-1",
        publisher: "Yediiklim",
        type: "genel_deneme",
        durationMin: 130,
        totalQuestions: 120,
        note: "Matematik geometri kısmı yetiştirilemedi",
        subjectResults: [
          {
            subjectId: SUBJECT_TURKCE_ID,
            correct: 25,
            wrong: 4, // Net = 25 - (4 / 4) = 24.0
            blank: 1,
          },
          {
            subjectId: SUBJECT_MATEMATIK_ID,
            correct: 20,
            wrong: 2, // Net = 20 - (2 / 4) = 19.5
            blank: 8,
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
      }),
    });

    expect(postRes.status).toBe(200);
    const createResult = (await postRes.json()) as { id: string };
    expect(createResult.id).toBeDefined();

    // Verify created exam
    const getRes = await fetch(`${baseUrl}/v1/exams/${createResult.id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(getRes.status).toBe(200);
    const exam = (await getRes.json()) as ExamDto;
    expect(exam.id).toBe(createResult.id);
    expect(exam.userId).toBe(USER_A_ID);
    expect(exam.name).toBe("Yediiklim TG-1");
    expect(exam.totalQuestions).toBe(120);
    expect(exam.subjectResults.length).toBe(2);

    const turkce = exam.subjectResults.find((s) => s.subjectId === SUBJECT_TURKCE_ID);
    expect(turkce).toBeDefined();
    expect(turkce!.net).toBe(24.0);

    const matematik = exam.subjectResults.find((s) => s.subjectId === SUBJECT_MATEMATIK_ID);
    expect(matematik).toBeDefined();
    expect(matematik!.net).toBe(19.5);

    expect(exam.topicResults.length).toBe(1);
    expect(exam.topicResults[0].topicId).toBe(TOPIC_PARAGRAF_ID);
  });

  it("4. IDOR Protection: User B cannot read, update, or delete User A exam", async () => {
    const created = await inMemoryRepo.createExam(USER_A_ID, {
      name: "Özel Deneme User A",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [
        {
          subjectId: SUBJECT_TURKCE_ID,
          correct: 30,
          wrong: 0,
          blank: 0,
        },
      ],
    });

    // User B attempts to read User A exam
    const readRes = await fetch(`${baseUrl}/v1/exams/${created.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(readRes.status).toBe(404);

    // User B attempts to update User A exam
    const updateRes = await fetch(`${baseUrl}/v1/exams/${created.id}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${tokenB}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Hack Deneme",
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [
          {
            subjectId: SUBJECT_TURKCE_ID,
            correct: 0,
            wrong: 30,
            blank: 0,
          },
        ],
      }),
    });
    expect(updateRes.status).toBe(404);

    // User B attempts to delete User A exam
    const deleteRes = await fetch(`${baseUrl}/v1/exams/${created.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(deleteRes.status).toBe(404);

    // Verify original exam is unaltered
    const original = await inMemoryRepo.getExamById(USER_A_ID, created.id);
    expect(original).not.toBeNull();
    expect(original!.name).toBe("Özel Deneme User A");
  });

  it("5. User A can update own exam and recalculate nets atomically", async () => {
    const created = await inMemoryRepo.createExam(USER_A_ID, {
      name: "İlk Giriş",
      type: "gy_brans",
      totalQuestions: 60,
      subjectResults: [
        {
          subjectId: SUBJECT_TURKCE_ID,
          correct: 20,
          wrong: 4, // net 19
          blank: 6,
        },
      ],
    });

    const updateRes = await fetch(`${baseUrl}/v1/exams/${created.id}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Düzeltilmiş Giriş",
        type: "gy_brans",
        totalQuestions: 60,
        subjectResults: [
          {
            subjectId: SUBJECT_TURKCE_ID,
            correct: 24,
            wrong: 0, // net 24
            blank: 6,
          },
        ],
      }),
    });

    expect(updateRes.status).toBe(200);

    const updated = await inMemoryRepo.getExamById(USER_A_ID, created.id);
    expect(updated!.name).toBe("Düzeltilmiş Giriş");
    expect(updated!.subjectResults[0].net).toBe(24.0);
  });

  it("6. User A can delete own exam", async () => {
    const created = await inMemoryRepo.createExam(USER_A_ID, {
      name: "Silinecek Deneme",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: 10, wrong: 10, blank: 10 }],
    });

    const deleteRes = await fetch(`${baseUrl}/v1/exams/${created.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    });

    expect(deleteRes.status).toBe(200);
    const delJson = await deleteRes.json();
    expect(delJson.success).toBe(true);

    const check = await inMemoryRepo.getExamById(USER_A_ID, created.id);
    expect(check).toBeNull();
  });

  it("7. List exams calculates total net and returns sorted summary", async () => {
    await inMemoryRepo.createExam(USER_A_ID, {
      date: "2026-08-01",
      name: "Deneme 1",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [
        { subjectId: SUBJECT_TURKCE_ID, correct: 20, wrong: 4, blank: 6 }, // 19 net
        { subjectId: SUBJECT_MATEMATIK_ID, correct: 15, wrong: 4, blank: 11 }, // 14 net -> total 33 net
      ],
    });

    await inMemoryRepo.createExam(USER_A_ID, {
      date: "2026-08-15",
      name: "Deneme 2",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [
        { subjectId: SUBJECT_TURKCE_ID, correct: 25, wrong: 0, blank: 5 }, // 25 net
        { subjectId: SUBJECT_MATEMATIK_ID, correct: 20, wrong: 0, blank: 10 }, // 20 net -> total 45 net
      ],
    });

    const listRes = await fetch(`${baseUrl}/v1/exams`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as ExamListResponse;
    expect(listJson.totalCount).toBe(2);
    // Deneme 2 is newer (2026-08-15)
    expect(listJson.items[0].name).toBe("Deneme 2");
    expect(listJson.items[0].totalNet).toBe(45);
    expect(listJson.items[1].name).toBe("Deneme 1");
    expect(listJson.items[1].totalNet).toBe(33);
  });

  it("8. Input validation rejects invalid payloads", async () => {
    // Missing subjectResults (min 1 required)
    const emptySubjectsRes = await fetch(`${baseUrl}/v1/exams`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Test Deneme",
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [],
      }),
    });
    expect(emptySubjectsRes.status).toBe(400);

    // Negative numbers
    const negativeRes = await fetch(`${baseUrl}/v1/exams`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Test Deneme",
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [{ subjectId: SUBJECT_TURKCE_ID, correct: -5, wrong: 0, blank: 0 }],
      }),
    });
    expect(negativeRes.status).toBe(400);
  });
});
