import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type {
  TopicProgressDto,
  UserProgressOverviewDto,
  SetTopicCompletedResponse,
  WrongAnswerListResponse,
  DueReviewsSummaryDto,
  CreateStudySessionResponse,
  ProgressMetaDto,
} from "@kpss/contracts";

describe("PROGRESS-SERVICE-EXTRACT-A: Progress API Independent Tests", () => {
  let app: ProgressAppInstance;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;

  const USER_A_ID = "user-progress-aaa-111-verified";
  const USER_B_ID = "user-progress-bbb-222-verified";
  const TOKEN_A = "test-progress-token-user-a";
  const TOKEN_B = "test-progress-token-user-b";
  const INVALID_TOKEN = "invalid-expired-garbage-token";

  // CURRICULUM-IDENTITY-NORMALIZE-A: canonical @kpss/curriculum keys, not UUIDs.
  const TOPIC_ID = "temel-kavramlar";
  const SUBJECT_ID = "matematik";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(TOKEN_A, {
      sub: USER_A_ID,
      email: "student-a@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(TOKEN_B, {
      sub: USER_B_ID,
      email: "student-b@kpss.test",
      role: "authenticated",
    });

    app = createProgressApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-progress-api-test",
        serviceSecret: "test-progress-service-secret-token",
      },
      verifier: testVerifier,
    });


    const { port } = await app.server.listen(0, "127.0.0.1");
    serverUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  // ==========================================
  // HEALTH
  // ==========================================

  it("1. Health Live: Returns healthy status and uptime", async () => {
    const res = await fetch(`${serverUrl}/health/live`);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.service).toBe("kpss-progress-api-test");
    expect(typeof body.uptimeSeconds).toBe("number");
  });

  it("2. Health Ready: Persistence check passes", async () => {
    const res = await fetch(`${serverUrl}/health/ready`);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.checks?.persistence?.status).toBe("ok");
  });

  // ==========================================
  // META
  // ==========================================

  it("3. Meta: Returns service metadata and capabilities", async () => {
    const res = await fetch(`${serverUrl}/v1/meta`);
    expect(res.status).toBe(200);

    const meta = (await res.json()) as ProgressMetaDto;
    expect(meta.service).toBe("kpss-progress-api-test");
    expect(meta.capabilities.topicProgress).toBe(true);
    expect(meta.capabilities.wrongAnswers).toBe(true);
    expect(meta.capabilities.spacedRepetition).toBe(true);
    expect(meta.capabilities.studySessions).toBe(true);
    expect(meta.capabilities.masteryScore).toBe(true);
  });

  // ==========================================
  // AUTH: Missing / Invalid / Verified
  // ==========================================

  it("4. Missing auth returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/overview`);
    expect(res.status).toBe(401);
  });

  it("5. Invalid auth token returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/overview`, {
      headers: { Authorization: `Bearer ${INVALID_TOKEN}` },
    });
    expect(res.status).toBe(401);
  });

  it("6. Valid verified user accepted (identity from JWT sub)", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/overview`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    const overview = (await res.json()) as UserProgressOverviewDto;
    expect(overview.userId).toBe(USER_A_ID);
  });

  // ==========================================
  // TOPIC PROGRESS
  // ==========================================

  it("7. GET /v1/progress/topics returns empty list for new user", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/topics`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    const topics = (await res.json()) as TopicProgressDto[];
    expect(Array.isArray(topics)).toBe(true);
    expect(topics.length).toBe(0);
  });

  it("8. POST /v1/progress/topics/:id/complete sets completion", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/topics/${TOPIC_ID}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as SetTopicCompletedResponse;
    expect(body.topicId).toBe(TOPIC_ID);
    expect(body.isCompleted).toBe(true);
    expect(body.srItemCreated).toBe(true);
  });

  it("9. GET /v1/progress/topics/:id returns progress after completion", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/topics/${TOPIC_ID}`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    const progress = (await res.json()) as TopicProgressDto;
    expect(progress.topicId).toBe(TOPIC_ID);
    expect(progress.isCompleted).toBe(true);
    expect(progress.userId).toBe(USER_A_ID);
  });

  it("10. Duplicate completion is idempotent", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/topics/${TOPIC_ID}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as SetTopicCompletedResponse;
    expect(body.isCompleted).toBe(true);
    // Second time should NOT create another SR item
    expect(body.srItemCreated).toBe(false);
  });

  // ==========================================
  // CROSS-USER ISOLATION
  // ==========================================

  it("11. User B cannot see User A progress", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/topics/${TOPIC_ID}`, {
      headers: { Authorization: `Bearer ${TOKEN_B}` },
    });
    // User B has no progress for this topic
    expect(res.status).toBe(404);
  });

  // ==========================================
  // WRONG ANSWERS
  // ==========================================

  let createdWrongAnswerId: string;

  it("12. POST /v1/wrong-answers creates a wrong answer record", async () => {
    const res = await fetch(`${serverUrl}/v1/wrong-answers`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subjectId: SUBJECT_ID,
        topicId: TOPIC_ID,
        mistakeReason: "bilgi_eksikligi",
        correctReasoning: "Doğru cevap X çünkü Y.",
        difficulty: "orta",
        tags: ["matematik", "temel"],
      }),
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as { id: string };
    expect(typeof body.id).toBe("string");
    createdWrongAnswerId = body.id;
  });

  it("13. GET /v1/wrong-answers returns the created record", async () => {
    const res = await fetch(`${serverUrl}/v1/wrong-answers`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as WrongAnswerListResponse;
    expect(body.items.length).toBe(1);
    expect(body.items[0].id).toBe(createdWrongAnswerId);
    expect(body.items[0].userId).toBe(USER_A_ID);
    expect(body.items[0].status).toBe("acik");
    expect(body.items[0].mistakeReason).toBe("bilgi_eksikligi");
  });

  it("14. GET /v1/wrong-answers/:id returns specific record", async () => {
    const res = await fetch(`${serverUrl}/v1/wrong-answers/${createdWrongAnswerId}`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.id).toBe(createdWrongAnswerId);
  });

  it("15. User B cannot access User A wrong answer", async () => {
    const res = await fetch(`${serverUrl}/v1/wrong-answers/${createdWrongAnswerId}`, {
      headers: { Authorization: `Bearer ${TOKEN_B}` },
    });
    expect(res.status).toBe(404);
  });

  it("16. PUT /v1/wrong-answers/:id updates record", async () => {
    const res = await fetch(`${serverUrl}/v1/wrong-answers/${createdWrongAnswerId}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subjectId: SUBJECT_ID,
        topicId: TOPIC_ID,
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Güncellendi.",
      }),
    });
    expect(res.status).toBe(200);
  });

  it("17. DELETE /v1/wrong-answers/:id removes record", async () => {
    const res = await fetch(`${serverUrl}/v1/wrong-answers/${createdWrongAnswerId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    // Verify deleted
    const verify = await fetch(`${serverUrl}/v1/wrong-answers`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    const body = (await verify.json()) as WrongAnswerListResponse;
    expect(body.items.length).toBe(0);
  });

  // ==========================================
  // REVIEWS (SPACED REPETITION)
  // ==========================================

  it("18. GET /v1/reviews/due returns due items", async () => {
    const res = await fetch(`${serverUrl}/v1/reviews/due`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as DueReviewsSummaryDto;
    expect(typeof body.dueTodayCount).toBe("number");
    expect(typeof body.overdueCount).toBe("number");
    expect(Array.isArray(body.items)).toBe(true);
  });

  it("19. POST /v1/reviews/submit with invalid result returns 400", async () => {
    const res = await fetch(`${serverUrl}/v1/reviews/submit`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ srItemId: "some-id", result: "INVALID" }),
    });
    expect(res.status).toBe(400);
  });

  // ==========================================
  // STUDY SESSIONS
  // ==========================================

  it("20. GET /v1/study-sessions returns empty for new user", async () => {
    const res = await fetch(`${serverUrl}/v1/study-sessions`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    const sessions = await res.json();
    expect(Array.isArray(sessions)).toBe(true);
    expect(sessions.length).toBe(0);
  });

  it("21. POST /v1/study-sessions creates a study session", async () => {
    const res = await fetch(`${serverUrl}/v1/study-sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subjectId: SUBJECT_ID,
        topicId: TOPIC_ID,
        questionCount: 10,
        correct: 7,
        wrong: 2,
        blank: 1,
      }),
    });
    expect(res.status).toBe(200);

    const body = (await res.json()) as CreateStudySessionResponse;
    expect(body.summary.questionCount).toBe(10);
    expect(body.summary.correct).toBe(7);
    expect(body.summary.wrong).toBe(2);
    expect(body.summary.blank).toBe(1);
    expect(body.impact.affectedDates.length).toBeGreaterThan(0);
  });

  it("22. POST /v1/study-sessions rejects mismatched sum", async () => {
    const res = await fetch(`${serverUrl}/v1/study-sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subjectId: SUBJECT_ID,
        topicId: TOPIC_ID,
        questionCount: 10,
        correct: 5,
        wrong: 3,
        blank: 1, // 5+3+1=9 ≠ 10
      }),
    });
    expect(res.status).toBe(400);
  });

  it("23. POST /v1/study-sessions rejects negative values", async () => {
    const res = await fetch(`${serverUrl}/v1/study-sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subjectId: SUBJECT_ID,
        topicId: TOPIC_ID,
        questionCount: 10,
        correct: -1,
        wrong: 5,
        blank: 6,
      }),
    });
    expect(res.status).toBe(400);
  });

  // ==========================================
  // INPUT VALIDATION
  // ==========================================

  it("24. POST /v1/wrong-answers rejects missing required fields", async () => {
    const res = await fetch(`${serverUrl}/v1/wrong-answers`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ subjectId: SUBJECT_ID }),
    });
    expect(res.status).toBe(400);
  });

  it("25. GET /v1/study-sessions rejects invalid limit", async () => {
    const res = await fetch(`${serverUrl}/v1/study-sessions?limit=999`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(400);
  });

  // ==========================================
  // OVERVIEW
  // ==========================================

  it("26. GET /v1/progress/overview reflects accumulated state", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/overview`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);

    const overview = (await res.json()) as UserProgressOverviewDto;
    expect(overview.userId).toBe(USER_A_ID);
    expect(overview.totalCompletedTopics).toBe(1);
    // No raw DB rows should be leaked (userId is derived from JWT, not from client input)
    expect(typeof overview.overallMasteryScore).toBe("number");
    expect(typeof overview.totalActiveSrItems).toBe("number");
    expect(typeof overview.totalOpenWrongAnswers).toBe("number");
  });

  // ==========================================
  // BACKUP EXPORT & IMPORT
  // ==========================================

  it("27. GET /v1/progress/export exports complete Progress backup slice", async () => {
    const res = await fetch(`${serverUrl}/v1/progress/export`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.userTopicProgress)).toBe(true);
    expect(Array.isArray(body.studySessions)).toBe(true);
    expect(Array.isArray(body.wrongAnswers)).toBe(true);
    expect(Array.isArray(body.srItems)).toBe(true);
    expect(Array.isArray(body.srReviews)).toBe(true);
  });

  it("28. PUT /v1/progress/import restores Progress backup slice", async () => {
    const importPayload = {
      userTopicProgress: [
        {
          topicId: "imported-topic-1",
          isCompleted: true,
          masteryScore: 85,
          masteryComponents: { accuracy: 90, srLevel: 80, exam: null },
        },
      ],
      studySessions: [],
      wrongAnswers: [],
      srItems: [],
      srReviews: [],
    };

    const res = await fetch(`${serverUrl}/v1/progress/import`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(importPayload),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  // ==========================================
  // INTERNAL CRON & AI CONTEXT
  // ==========================================

  it("29. GET /v1/internal/progress/ai-context requires service-auth and returns context", async () => {
    // Without service auth
    const unauthorizedRes = await fetch(
      `${serverUrl}/v1/internal/progress/ai-context?userId=${USER_A_ID}`,
    );
    expect(unauthorizedRes.status).toBe(401);

    // With service auth
    const res = await fetch(
      `${serverUrl}/v1/internal/progress/ai-context?userId=${USER_A_ID}`,
      {
        headers: { "x-service-auth": "test-progress-service-secret-token" },
      },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(typeof body.todayQuestions).toBe("number");
    expect(typeof body.dueReviewsCount).toBe("number");
    expect(Array.isArray(body.priorityTopics)).toBe(true);
  });

  it("30. POST /v1/internal/progress/cron/mastery evaluates dirty topics", async () => {
    const res = await fetch(`${serverUrl}/v1/internal/progress/cron/mastery`, {
      method: "POST",
      headers: {
        "x-service-auth": "test-progress-service-secret-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: USER_A_ID }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.evaluatedTopicIds)).toBe(true);
    expect(Array.isArray(body.results)).toBe(true);
  });

  it("31. GET /v1/internal/progress/cron/sr-debt returns overdue and due counts", async () => {
    const res = await fetch(
      `${serverUrl}/v1/internal/progress/cron/sr-debt?userId=${USER_A_ID}&today=2026-08-28`,
      {
        headers: { "x-service-auth": "test-progress-service-secret-token" },
      },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(typeof body.overdueSrCount).toBe("number");
    expect(typeof body.dueTodaySrCount).toBe("number");
  });

  it("32. GET /v1/internal/progress/cron/candidates returns candidate user IDs", async () => {
    const res = await fetch(
      `${serverUrl}/v1/internal/progress/cron/candidates?today=2026-08-28`,
      {
        headers: { "x-service-auth": "test-progress-service-secret-token" },
      },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.priorityUserIds)).toBe(true);
  });
});

