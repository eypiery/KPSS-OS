import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../app.js";
import { InMemoryAnalyticsEngine } from "../adapters/in-memory-analytics-adapter.js";
import { createTestAnalyticsDatabase, type TestAnalyticsPostgresInstance } from "./test-pg-helper.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type {
  AnalyticsSummaryDto,
  SubjectHealthCardDto,
  TopicMasteryAnalysisDto,
  TrendMetricsDto,
  LearningInsightsResponse,
  AnalyticsMetaDto,
} from "@kpss/contracts";

describe("ANALYTICS-SERVICE-EXTRACT-A: Analytics API Independent Tests", () => {
  let app: AnalyticsAppInstance;
  let testVerifier: TestTokenVerifier;
  let inMemoryEngine: InMemoryAnalyticsEngine;
  let insightsDb: TestAnalyticsPostgresInstance;
  let serverUrl: string;

  const USER_A_ID = "user-analytics-aaa-111";
  const USER_B_ID = "user-analytics-bbb-222";

  const tokenA = "jwt-analytics-token-a-111";
  const tokenB = "jwt-analytics-token-b-222";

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

    inMemoryEngine = new InMemoryAnalyticsEngine();

    // Seed progress state for User A
    inMemoryEngine.topicProgressMap.set(USER_A_ID, [
      {
        topicId: "MAT-01",
        subjectId: "matematik",
        userId: USER_A_ID,
        isCompleted: true,
        masteryScore: 85,
        masteryComponents: { accuracy: 90, srLevel: 80, exam: 85, weights: { ws: 0.5, wr: 0.3, wd: 0.2 } },
        updatedAt: new Date().toISOString(),
      },
      {
        topicId: "MAT-02",
        subjectId: "matematik",
        userId: USER_A_ID,
        isCompleted: false,
        masteryScore: 30,
        masteryComponents: { accuracy: 25, srLevel: 30, exam: 35, weights: { ws: 0.5, wr: 0.3, wd: 0.2 } },
        updatedAt: new Date().toISOString(),
      },
      {
        topicId: "TRK-01",
        subjectId: "turkce",
        userId: USER_A_ID,
        isCompleted: true,
        masteryScore: 75,
        masteryComponents: { accuracy: 75, srLevel: 75, exam: null, weights: { ws: 0.5, wr: 0.3, wd: 0.2 } },
        updatedAt: new Date().toISOString(),
      },
    ]);

    inMemoryEngine.wrongAnswersMap.set(USER_A_ID, [
      {
        id: "wa-1",
        userId: USER_A_ID,
        subjectId: "matematik",
        topicId: "MAT-02",
        difficulty: "zor",
        mistakeReason: "islem_hatasi",
        correctReasoning: "İşlem önceliği hatası.",
        tags: ["islem"],
        status: "acik",
        consecutiveCorrect: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: "wa-2",
        userId: USER_A_ID,
        subjectId: "matematik",
        topicId: "MAT-02",
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Soru kökü olumsuzdu.",
        tags: ["dikkat"],
        status: "acik",
        consecutiveCorrect: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    inMemoryEngine.studySessionsMap.set(USER_A_ID, [
      {
        id: "ss-1",
        userId: USER_A_ID,
        subjectId: "matematik",
        topicId: "MAT-01",
        taskId: null,
        questionCount: 20,
        correct: 18,
        wrong: 2,
        blank: 0,
        durationMin: 25,
        source: "Deneme 1",
        date: todayStr,
        createdAt: new Date().toISOString(),
      },
      {
        id: "ss-2",
        userId: USER_A_ID,
        subjectId: "matematik",
        topicId: "MAT-02",
        taskId: null,
        questionCount: 10,
        correct: 4,
        wrong: 6,
        blank: 0,
        durationMin: 15,
        source: "Soru Bankası",
        date: yesterdayStr,
        createdAt: new Date().toISOString(),
      },
    ]);

    inMemoryEngine.dueReviewsMap.set(USER_A_ID, [
      {
        id: "sr-1",
        userId: USER_A_ID,
        refType: "konu",
        topicId: "MAT-01",
        currentStep: 3,
        lapseCount: 0,
        nextReviewDate: todayStr,
        status: "aktif",
        createdAt: new Date().toISOString(),
      },
    ]);

    insightsDb = await createTestAnalyticsDatabase();

    app = createAnalyticsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-analytics-api-test",
      },
      verifier: testVerifier,
      reader: inMemoryEngine,
      dbClient: insightsDb.sql,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (insightsDb) await insightsDb.close();
  });

  // ============================================================================
  // 1. HEALTH & META
  // ============================================================================

  it("1. GET /health returns service status ok", async () => {
    const res = await fetch(`${serverUrl}/health`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { status: string; service: string };
    expect(data.status).toBe("ok");
    expect(data.service).toBe("analytics-api");
  });

  it("2. GET /health/live and /health/ready return alive and ready", async () => {
    const live = await fetch(`${serverUrl}/health/live`);
    expect(live.status).toBe(200);
    expect((await live.json()) as { status: string }).toEqual({ status: "alive" });

    const ready = await fetch(`${serverUrl}/health/ready`);
    expect(ready.status).toBe(200);
    expect((await ready.json()) as { status: string }).toEqual({ status: "ready" });
  });

  it("3. GET /v1/meta returns capabilities and uptime", async () => {
    const res = await fetch(`${serverUrl}/v1/meta`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as AnalyticsMetaDto;
    expect(data.service).toBe("kpss-analytics-api");
    expect(data.capabilities.summary).toBe(true);
    expect(data.capabilities.subjects).toBe(true);
    expect(data.capabilities.topics).toBe(true);
    expect(data.capabilities.trends).toBe(true);
    expect(data.capabilities.insights).toBe(true);
  });

  // ============================================================================
  // 2. AUTHENTICATION & IDENTITY ISOLATION
  // ============================================================================

  it("4. GET /v1/summary without token returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/summary`);
    expect(res.status).toBe(401);
  });

  it("5. GET /v1/summary with verified token calculates summary accurately", async () => {
    const res = await fetch(`${serverUrl}/v1/summary`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as AnalyticsSummaryDto;

    expect(data.userId).toBe(USER_A_ID);
    expect(data.totalQuestionsSolved).toBe(30); // 20 + 10
    expect(data.overallAccuracyPct).toBe(73.3); // (18+4)/30 = 22/30 = 73.3%
    expect(data.totalCompletedTopics).toBe(2); // MAT-01 and TRK-01
    expect(data.openWrongAnswersCount).toBe(2);
    expect(data.activeSrReviewsCount).toBe(1);
    expect(data.dailyStreak).toBe(2); // today and yesterday
  });

  it("6. GET /v1/summary for User B is isolated with zero progress", async () => {
    const res = await fetch(`${serverUrl}/v1/summary`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as AnalyticsSummaryDto;

    expect(data.userId).toBe(USER_B_ID);
    expect(data.totalQuestionsSolved).toBe(0);
    expect(data.overallAccuracyPct).toBeNull();
    expect(data.totalCompletedTopics).toBe(0);
    expect(data.dailyStreak).toBe(0);
  });

  // ============================================================================
  // 3. SUBJECT HEALTH CARDS
  // ============================================================================

  it("7. GET /v1/subjects returns 6 canonical subject health cards", async () => {
    const res = await fetch(`${serverUrl}/v1/subjects`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status).toBe(200);
    const cards = (await res.json()) as SubjectHealthCardDto[];

    expect(cards.length).toBe(6);
    const matCard = cards.find((c) => c.id === "matematik");
    expect(matCard).toBeDefined();
    expect(matCard!.totalQuestions).toBe(30);
    expect(matCard!.completedTopics).toBe(1);
    expect(matCard!.weakTopics).toContain("MAT-02");
    expect(matCard!.strongTopics).toContain("MAT-01");
    expect(matCard!.openWrongCount).toBe(2);
  });

  // ============================================================================
  // 4. TOPIC MASTERY ANALYSIS
  // ============================================================================

  it("8. GET /v1/topics returns topics sorted by mastery score", async () => {
    const res = await fetch(`${serverUrl}/v1/topics`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status).toBe(200);
    const topics = (await res.json()) as TopicMasteryAnalysisDto[];

    expect(topics.length).toBe(3);
    expect(topics[0].id).toBe("MAT-02"); // lowest mastery first (30)
    expect(topics[0].masteryScore).toBe(30);
    expect(topics[0].questionsSolved).toBe(10);
    expect(topics[0].accuracyPct).toBe(40);
    expect(topics[0].openWrongCount).toBe(2);
  });

  it("9. GET /v1/topics?subjectId=turkce filters by subject", async () => {
    const res = await fetch(`${serverUrl}/v1/topics?subjectId=turkce`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status).toBe(200);
    const topics = (await res.json()) as TopicMasteryAnalysisDto[];

    expect(topics.length).toBe(1);
    expect(topics[0].id).toBe("TRK-01");
  });

  // ============================================================================
  // 5. TRENDS & HEATMAP
  // ============================================================================

  it("10. GET /v1/trends returns heatmap, volume, and mistake reasons", async () => {
    const res = await fetch(`${serverUrl}/v1/trends`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status).toBe(200);
    const trends = (await res.json()) as TrendMetricsDto;

    expect(trends.heatmap.length).toBe(2);
    expect(trends.mistakeReasons.some((m) => m.reason === "islem_hatasi")).toBe(true);
    expect(trends.mistakeReasons.some((m) => m.reason === "dikkat_hatasi")).toBe(true);
  });

  // ============================================================================
  // 6. LEARNING INSIGHTS
  // ============================================================================

  it("11. GET /v1/insights/learning generates actionable warnings and streak achievements", async () => {
    const res = await fetch(`${serverUrl}/v1/insights/learning`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as LearningInsightsResponse;

    expect(data.userId).toBe(USER_A_ID);
    expect(Array.isArray(data.insights)).toBe(true);
    const weakInsight = data.insights.find((i) => i.topicId === "MAT-02");
    expect(weakInsight).toBeDefined();
    expect(weakInsight!.type).toBe("warning");
    expect(weakInsight!.priority).toBe("yuksek");
  });
});
