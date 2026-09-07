import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createProgressApp, type ProgressAppInstance } from "../../../services/progress-api/src/app.js";
import { createTestProgressDatabase, type TestPostgresInstance } from "../../../services/progress-api/src/__tests__/test-pg-helper.js";
import { createPostgresProgressRepositories } from "../../../services/progress-api/src/adapters/postgres-progress-repository.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../../../services/analytics-api/src/app.js";
import { createInMemoryInsightsRepository } from "../../../services/analytics-api/src/adapters/in-memory-insights-repository.js";
import { ProgressServiceClient } from "@/lib/api-edge/progress-client";
import { AnalyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { TestTokenVerifier } from "@kpss/service-core";
import type { SubjectHealthCardDto, TopicMasteryAnalysisDto } from "@kpss/contracts";

describe("ANALYTICS-CUTOVER-A: End-to-End Application Traffic & Analytics API Seam Proofs", () => {
  let dbInstance: TestPostgresInstance;
  let progressApp: ProgressAppInstance;
  let analyticsApp: AnalyticsAppInstance;
  let progressClient: ProgressServiceClient;
  let analyticsClient: AnalyticsServiceClient;
  let testVerifier: TestTokenVerifier;

  const USER_A_ID = "aaaaaaaa-3333-4000-8000-000000000001";
  const USER_B_ID = "bbbbbbbb-4444-4000-8000-000000000002";

  const tokenA = "test-jwt-token-a-analytics-1111";
  const tokenB = "test-jwt-token-b-analytics-2222";

  // Canonical @kpss/curriculum topic keys (CURRICULUM-IDENTITY-NORMALIZE-A) —
  // lowercase slugs, so a §M9.3 study.session.completed v2 event materialized in
  // the same transaction as the study_sessions INSERT validates. TOPIC_1/TOPIC_2
  // are matematik topics; TOPIC_3 is a non-matematik topic so the per-subject
  // health-card assertions below still hold.
  const TOPIC_1 = "temel-kavramlar";
  const TOPIC_2 = "sayi-basamaklari";
  const TOPIC_3 = "guncel-anayasa-degisiklikleri";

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

    // 1. Boot Progress API
    progressApp = createProgressApp({
      config: { port: 0, environment: "test", serviceName: "kpss-progress-api-analytics-test" },
      verifier: testVerifier,
      repositories: repos,
    });
    const { port: progressPort } = await progressApp.server.listen(0);
    const progressBaseUrl = `http://127.0.0.1:${progressPort}`;
    progressClient = new ProgressServiceClient({ baseUrl: progressBaseUrl, timeoutMs: 3000 });

    // 2. Boot Analytics API wired to Progress API
    analyticsApp = createAnalyticsApp({
      config: {
        port: 0,
        environment: "production",
        serviceName: "kpss-analytics-api-e2e-test",
        progressApiBaseUrl: progressBaseUrl,
      },
      verifier: testVerifier,
      insightsRepository: createInMemoryInsightsRepository(),
    });
    const { port: analyticsPort } = await analyticsApp.server.listen(0);
    const analyticsBaseUrl = `http://127.0.0.1:${analyticsPort}`;
    process.env.ANALYTICS_API_BASE_URL = analyticsBaseUrl;
    analyticsClient = new AnalyticsServiceClient({ baseUrl: analyticsBaseUrl, timeoutMs: 3000 });

    // 3. Seed real Progress state for User A through Progress API
    await progressClient.setTopicCompleted(tokenA, TOPIC_1);
    await progressClient.setTopicCompleted(tokenA, TOPIC_3);

    await progressClient.createWrongAnswer(tokenA, {
      subjectId: "matematik",
      topicId: TOPIC_2,
      difficulty: "zor",
      mistakeReason: "islem_hatasi",
      correctReasoning: "Parantez içi önceliği unutuldu.",
      tags: ["mat"],
    });

    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    await progressClient.createStudySession(tokenA, {
      subjectId: "matematik",
      topicId: TOPIC_1,
      questionCount: 20,
      correct: 18,
      wrong: 2,
      blank: 0,
      durationMin: 25,
      date: todayStr,
    });

    await progressClient.createStudySession(tokenA, {
      subjectId: "matematik",
      topicId: TOPIC_2,
      questionCount: 10,
      correct: 6,
      wrong: 4,
      blank: 0,
      durationMin: 15,
      date: yesterdayStr,
    });
  });

  afterAll(async () => {
    if (analyticsApp) await analyticsApp.close();
    if (progressApp) await progressApp.close();
    if (dbInstance) await dbInstance.close();
  });

  it("1. Proof: Analytics Summary derives accurate metrics via Analytics API -> Progress API", async () => {
    const summary = await analyticsClient.getSummary(tokenA);
    expect(summary).not.toBeNull();
    expect(summary!.userId).toBe(USER_A_ID);
    expect(summary!.totalQuestionsSolved).toBe(30);
    expect(summary!.overallAccuracyPct).toBe(80); // (18 + 6) / 30 = 24 / 30 = 80%
    expect(summary!.totalCompletedTopics).toBe(2);
    expect(summary!.openWrongAnswersCount).toBe(1);
    expect(summary!.dailyStreak).toBe(2);
  });

  it("2. Proof: Subject Health Cards reflect real Progress data per subject", async () => {
    const cards: SubjectHealthCardDto[] = await analyticsClient.getSubjectHealthCards(tokenA);
    expect(cards.length).toBe(6);

    const matCard = cards.find((c) => c.id === "matematik");
    expect(matCard).toBeDefined();
    expect(matCard!.totalQuestions).toBe(30);
    expect(matCard!.completedTopics).toBe(1); // TOPIC_1 is completed, TOPIC_2 is not
    expect(matCard!.openWrongCount).toBe(1);
    expect(matCard!.accuracyOverall).toBe(80);
  });

  it("3. Proof: Topic Mastery Analysis lists all topics sorted by mastery score", async () => {
    const topics: TopicMasteryAnalysisDto[] = await analyticsClient.getTopicMasteryList(tokenA);
    expect(topics.length).toBeGreaterThanOrEqual(2);

    const topic1 = topics.find((t) => t.id === TOPIC_1);
    expect(topic1).toBeDefined();
    expect(topic1!.questionsSolved).toBe(20);
    expect(topic1!.accuracyPct).toBe(90); // 18 / 20 = 90%
  });

  it("4. Proof: Trend Metrics returns activity heatmap and mistake distributions", async () => {
    const trends = await analyticsClient.getTrends(tokenA);
    expect(trends).not.toBeNull();
    expect(trends!.heatmap.length).toBe(2);
    expect(trends!.mistakeReasons.some((m) => m.reason === "islem_hatasi")).toBe(true);
  });

  it("5. Proof: Learning Insights derives actionable advice from real progress state", async () => {
    const insights = await analyticsClient.getLearningInsights(tokenA);
    expect(insights).not.toBeNull();
    expect(insights!.userId).toBe(USER_A_ID);
    expect(Array.isArray(insights!.insights)).toBe(true);
  });

  it("6. Proof: Topic Detail derives topic-specific read model with wrongs and mastery", async () => {
    const detail = await analyticsClient.getTopicDetail(tokenA, TOPIC_2);
    expect(detail).not.toBeNull();
    expect(detail!.id).toBe(TOPIC_2);
    expect(detail!.subjectName).toBe("Matematik");
    expect(detail!.isCompleted).toBe(false);
    expect(detail!.wrongAnswers.length).toBe(1);
    expect(detail!.wrongAnswers[0].mistakeReason).toBe("islem_hatasi");
  });

  it("7. Proof: Weekly Report Metrics derives weekly subject progress & best/worst topics", async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const weekly = await analyticsClient.getWeeklyReportMetrics(tokenA, {
      isoHafta: "2026-W35",
      startDate: yesterdayStr,
      endDate: todayStr,
    });
    expect(weekly).not.toBeNull();
    expect(weekly!.subjectProgress.some((s: { subjectId: string; questionCount: number }) => s.subjectId === "matematik" && s.questionCount === 30)).toBe(true);
  });

  it("8. Proof: Phase Report Metrics aggregates phase volume by subject", async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const phase = await analyticsClient.getPhaseReportMetrics(tokenA, {
      faz: "temel_ogrenme",
      startDate: yesterdayStr,
      endDate: todayStr,
    });
    expect(phase).not.toBeNull();
    expect(phase!.questionsActual).toBe(30);
    expect(phase!.actualBySubject.find((s: { subjectId: string; total: number }) => s.subjectId === "matematik")?.total).toBe(30);
  });

  it("9. Proof: Cross-User Isolation — User B receives clean zero-state without leaking User A", async () => {
    const userBSummary = await analyticsClient.getSummary(tokenB);
    expect(userBSummary).not.toBeNull();
    expect(userBSummary!.userId).toBe(USER_B_ID);
    expect(userBSummary!.totalQuestionsSolved).toBe(0);
    expect(userBSummary!.overallAccuracyPct).toBeNull();
    expect(userBSummary!.totalCompletedTopics).toBe(0);
    expect(userBSummary!.openWrongAnswersCount).toBe(0);
    expect(userBSummary!.dailyStreak).toBe(0);
  });
});
