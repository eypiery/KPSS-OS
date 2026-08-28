import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import {
  dailyMetrics,
  exams,
  examSubjectResults,
  programDays,
  settings,
  srItems,
  studySessions,
  tasks,
  wrongAnswers,
} from "@/db/schema/legacy";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  pickTopicFixtures,
  tryConnect,
} from "@/db/__tests__/test-db";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { buildAiCoachContext } from "../context";

let dbAvailable = false;
let userA: string;
let userB: string;

beforeAll(async () => {
  const sql = await tryConnect();
  dbAvailable = sql !== null;
  if (!dbAvailable) return;
  await sql?.end({ timeout: 1 });

  userA = await createTestAuthUser();
  userB = await createTestAuthUser();

  vi.spyOn(settingsServiceClient, "systemGetSettings").mockImplementation(async (uid: string) => {
    if (uid === userA) {
      return {
        userId: userA,
        examDate: "2026-10-15",
        targetNetTotal: 85,
        targetNets: {},
        dailyReviewCap: 40,
        srDebtThreshold: 15,
        theme: "dark",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }
    return null;
  });
});

afterAll(async () => {
  if (!dbAvailable) return;

  // Temizlik - Foreign key bağımlılık sırasına dikkat
  if (userA) {
    await db.delete(srItems).where(eq(srItems.userId, userA));
    await db.delete(studySessions).where(eq(studySessions.userId, userA));
    await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userA));
    await db.delete(tasks).where(eq(tasks.userId, userA));
    await db.delete(programDays).where(eq(programDays.userId, userA));
    await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, userA));
    await db.delete(exams).where(eq(exams.userId, userA));
    await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userA));
    await db.delete(settings).where(eq(settings.userId, userA));
    await deleteTestAuthUser(userA);
  }
  if (userB) {
    await db.delete(srItems).where(eq(srItems.userId, userB));
    await db.delete(studySessions).where(eq(studySessions.userId, userB));
    await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userB));
    await db.delete(tasks).where(eq(tasks.userId, userB));
    await db.delete(programDays).where(eq(programDays.userId, userB));
    await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, userB));
    await db.delete(exams).where(eq(exams.userId, userB));
    await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userB));
    await db.delete(settings).where(eq(settings.userId, userB));
    await deleteTestAuthUser(userB);
  }
});

describe("AI Coach Context Integration Tests", () => {
  it("oturum açmış kullanıcının çalışma verilerini doğru ve yalıtılmış şekilde toplar", async () => {
    if (!dbAvailable) return;

    const topicFixtures = await pickTopicFixtures(3);
    const t1 = topicFixtures[0];

    // User A verileri: Settings, DailyMetrics, StudySession, WrongAnswer, Exam
    await db.insert(settings).values({
      userId: userA,
      examDate: "2026-10-15",
      targetNetTotal: "85.00",
      targetNets: {},
    });

    await db.insert(dailyMetrics).values({
      userId: userA,
      date: "2026-08-26",
      totalQuestions: 100,
      totalCorrect: 80,
      totalWrong: 15,
      totalBlank: 5,
      studyMinutes: 120,
      perSubject: {},
      streak: 5,
    });

    await db.insert(studySessions).values({
      userId: userA,
      subjectId: t1.subjectId,
      topicId: t1.id,
      questionCount: 50,
      correct: 40,
      wrong: 10,
      blank: 0,
      durationMin: 60,
    });

    // 3 adet yanlış cevap ekleyelim
    for (let i = 0; i < 3; i++) {
      await db.insert(wrongAnswers).values({
        userId: userA,
        subjectId: t1.subjectId,
        topicId: t1.id,
        status: "acik",
        mistakeReason: "bilgi_eksigi",
        correctReasoning: "Doğru formül x = v * t",
      });
    }

    // User A deneme
    const [examA] = await db
      .insert(exams)
      .values({
        userId: userA,
        name: "User A Deneme TG-1",
        date: "2026-08-25",
        type: "genel_deneme",
        totalQuestions: 120,
        durationMin: 130,
      })
      .returning();

    await db.insert(examSubjectResults).values({
      userId: userA,
      examId: examA.id,
      subjectId: t1.subjectId,
      correct: 25,
      wrong: 5,
      blank: 0,
    });

    // User B verileri (User A'nın bağlamına KARIŞMAMALI)
    await db.insert(exams).values({
      userId: userB,
      name: "User B Gizli Deneme",
      date: "2026-08-25",
      type: "genel_deneme",
      totalQuestions: 120,
    });

    // User A için bağlamı derle
    const context = await buildAiCoachContext(userA);

    expect(context.snapshotDate).toBeDefined();
    expect(context.targetExamDate).toBe("2026-10-15");
    expect(context.recentStudySummary.totalQuestions).toBe(100);
    expect(context.recentStudySummary.correctCount).toBe(80);
    expect(context.recentStudySummary.wrongCount).toBe(15);
    expect(context.recentStudySummary.successRatePercentage).toBe(80);

    // En zayıf konularda t1 bulunmalı
    expect(context.weakestTopics.length).toBeGreaterThanOrEqual(1);
    expect(context.weakestTopics[0].wrongCount).toBe(3);

    // Denemelerde sadece User A'nın denemesi olmalı
    expect(context.recentExams.some((e) => e.examName === "User A Deneme TG-1")).toBe(true);
    expect(context.recentExams.some((e) => e.examName === "User B Gizli Deneme")).toBe(false);

    // Yanlış defteri gerekçeleri
    expect(context.wrongAnswersBacklog.unresolvedCount).toBe(3);
    expect(context.wrongAnswersBacklog.recentReasons).toContain("bilgi_eksigi");
  });

  it("bağlam hassas kimlik bilgileri, parola veya token içermez", async () => {
    if (!dbAvailable) return;

    const context = await buildAiCoachContext(userA);
    const jsonString = JSON.stringify(context);

    expect(jsonString).not.toContain("@kpss-os.test");
    expect(jsonString).not.toContain("password");
    expect(jsonString).not.toContain("jwt");
    expect(jsonString).not.toContain("bearer");
    expect(jsonString).not.toContain("service_role");
  });

  it("bağlam üst sınırları aşmaz", async () => {
    if (!dbAvailable) return;

    const context = await buildAiCoachContext(userA);
    expect(context.weakestTopics.length).toBeLessThanOrEqual(7);
    expect(context.recentExams.length).toBeLessThanOrEqual(5);
    expect(context.spacedRepetitionBacklog.dueItemsPreview.length).toBeLessThanOrEqual(10);
  });
});
