import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import {
  dailyMetrics,
  examSubjectResults,
  examTopicResults,
  exams,
  settings,
  srItems,
  srReviews,
  studySessions,
  userTopicProgress,
  wrongAnswers,
} from "@/db/schema";
import { exportDataJsonCore } from "@/application/data-export";
import { importDataJsonCore } from "@/application/data-import";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * S4-C — JSON export→import round-trip. PLANNER-CUTOVER-CLOSE-A: the
 * `program_days` / `tasks` slice of the backup now flows through the Planner
 * service (v3 envelope, canonical `subjectKey`), while the remaining Core tables
 * (settings / study_sessions / exams / sr / …) are unchanged.
 */
async function deleteAllForUser(uid: string) {
  await h.clearAnalyticsUser(uid);
  await db.delete(srReviews).where(eq(srReviews.userId, uid));
  await db.delete(srItems).where(eq(srItems.userId, uid));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, uid));
  await db.delete(examTopicResults).where(eq(examTopicResults.userId, uid));
  await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, uid));
  await db.delete(exams).where(eq(exams.userId, uid));
  await db.delete(studySessions).where(eq(studySessions.userId, uid));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, uid));
  await db.delete(settings).where(eq(settings.userId, uid));
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, uid));
}

let sourceUserId: string;
let targetUserId: string;
let dbAvailable = false;
let h: CronHarness;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  h = await startCronHarness();
  sourceUserId = await createTestAuthUser();
  targetUserId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(sourceUserId).catch(() => {});
  await deleteTestAuthUser(targetUserId).catch(() => {});
  await h.close();
});

afterEach(async () => {
  if (!dbAvailable) return;
  await deleteAllForUser(sourceUserId);
  await deleteAllForUser(targetUserId);
  await h.clearPlannerUser(sourceUserId);
  await h.clearPlannerUser(targetUserId);
});

describe("exportDataJsonCore / importDataJsonCore — round-trip", () => {
  it("Planner programı + Core tabloları boş bir hedef hesaba doğru aktarır (carry lineage + canonical key)", async () => {
    if (!dbAvailable) return skipMessage("export/import round-trip");

    await db.insert(settings).values({
      userId: sourceUserId,
      examDate: "2026-10-04",
      targetNetTotal: "90.00",
      targetNets: {},
    });

    const [{ id: topicId, subjectId }] = await pickTopicFixtures(1);

    await db.insert(userTopicProgress).values({
      userId: sourceUserId,
      topicId,
      isCompleted: true,
      masteryScore: 72,
      masteryComponents: { accuracy: 80, srLevel: 60, exam: null },
    });

    // Planner program: original task carried day1 -> day2.
    const originalTaskId = randomUUID();
    await h.seedPlannerProgram(sourceUserId, [
      {
        date: "2026-07-15",
        dayNumber: 1,
        tasks: [{ id: originalTaskId, type: "tekrar", title: "Devreden görev", status: "devredildi" }],
      },
      {
        date: "2026-07-16",
        dayNumber: 2,
        tasks: [
          {
            type: "tekrar",
            title: "Devreden görev",
            status: "bekliyor",
            carriedFromTaskId: originalTaskId,
            carryCount: 1,
          },
        ],
      },
    ]);

    await db.insert(studySessions).values({
      userId: sourceUserId,
      date: "2026-07-15",
      subjectId,
      topicId,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });

    const [exam] = await db
      .insert(exams)
      .values({ userId: sourceUserId, date: "2026-07-20", name: "Deneme 1", type: "genel_deneme", totalQuestions: 120 })
      .returning({ id: exams.id });
    await db.insert(examSubjectResults).values({
      userId: sourceUserId,
      examId: exam.id,
      subjectId,
      correct: 25,
      wrong: 4,
      blank: 1,
    });
    await db.insert(examTopicResults).values({
      userId: sourceUserId,
      examId: exam.id,
      topicId,
      correctCount: 8,
      wrongCount: 2,
      blankCount: 0,
    });

    const [wrongAnswer] = await db
      .insert(wrongAnswers)
      .values({
        userId: sourceUserId,
        subjectId,
        topicId,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Test",
      })
      .returning({ id: wrongAnswers.id });

    const [srItemTopic] = await db
      .select({ id: srItems.id, currentStep: srItems.currentStep })
      .from(srItems)
      .where(and(eq(srItems.userId, sourceUserId), eq(srItems.topicId, topicId), eq(srItems.refType, "konu")));
    await db.insert(srReviews).values({
      userId: sourceUserId,
      srItemId: srItemTopic.id,
      result: "hatirladim",
      stepBefore: 1,
      stepAfter: 3,
    });

    const [yanlisSrItem] = await db
      .select({ id: srItems.id, currentStep: srItems.currentStep })
      .from(srItems)
      .where(eq(srItems.wrongAnswerId, wrongAnswer.id));
    await db.insert(srReviews).values([
      { userId: sourceUserId, srItemId: yanlisSrItem.id, result: "hatirladim", stepBefore: 1, stepAfter: 3 },
      { userId: sourceUserId, srItemId: yanlisSrItem.id, result: "hatirladim", stepBefore: 3, stepAfter: 7 },
    ]);

    // INSIGHTS-CUTOVER-A — the `insights` slice lives in the Analytics service.
    await h.seedAnalyticsInsight(sourceUserId, { title: "Test içgörü", body: "Test gövde", ruleKey: "R1" });

    await db.insert(dailyMetrics).values({ userId: sourceUserId, date: "2026-07-15", perSubject: {}, streak: 1 });

    // --- export ---
    const exported = await withRlsDb(sourceUserId, (tx) =>
      exportDataJsonCore(tx, sourceUserId, h.token(sourceUserId)),
    );
    expect(exported.version).toBe(3);
    expect(exported.programDays).toHaveLength(2);
    expect(exported.tasks).toHaveLength(2);
    const exportedCarried = exported.tasks.find((t) => t.carriedFromTaskId !== null);
    expect(exportedCarried?.carriedFromTaskId).toBe(originalTaskId);
    expect(exported.userTopicProgress).toHaveLength(1);
    expect(exported.wrongAnswers).toHaveLength(1);
    expect(exported.srItems).toHaveLength(2);
    expect(exported.srReviews).toHaveLength(3);
    expect(exported.insights).toHaveLength(1);
    expect(exported.insights[0]).toMatchObject({ ruleKey: "R1", title: "Test içgörü" });

    // real "restore to fresh project": source must be gone first (ids are preserved)
    await deleteAllForUser(sourceUserId);
    await h.clearPlannerUser(sourceUserId);

    // --- import ---
    await withRlsDb(targetUserId, (tx) =>
      importDataJsonCore(tx, targetUserId, exported, h.token(targetUserId)),
    );

    // Planner program restored through the service
    const restored = await plannerServiceClient.getProgramOverview(h.token(targetUserId));
    expect(restored.totalDays).toBe(2);
    const day2 = await plannerServiceClient.getProgramDay(h.token(targetUserId), 2);
    const carried = day2!.tasks.find((t) => t.carriedFromTaskId !== null);
    expect(carried?.carriedFromTaskId).toBe(originalTaskId);
    expect(carried?.carryCount).toBe(1);

    const importedProgress = await db
      .select()
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, targetUserId));
    expect(importedProgress).toHaveLength(1);
    expect(importedProgress[0]).toMatchObject({ topicId, isCompleted: true, masteryScore: 72 });
    expect(importedProgress[0].userId).toBe(targetUserId);

    const importedExamResults = await db
      .select()
      .from(examSubjectResults)
      .where(eq(examSubjectResults.userId, targetUserId));
    expect(importedExamResults).toHaveLength(1);
    expect(Number(importedExamResults[0].net)).toBeCloseTo(25 - 4 / 4, 5);

    const importedSrItems = await db.select().from(srItems).where(eq(srItems.userId, targetUserId));
    expect(importedSrItems).toHaveLength(2);
    const importedYanlisSrItem = importedSrItems.find((i) => i.refType === "yanlis");
    expect(importedYanlisSrItem?.currentStep).toBe(yanlisSrItem.currentStep);

    const importedWrongAnswers = await db.select().from(wrongAnswers).where(eq(wrongAnswers.userId, targetUserId));
    expect(importedWrongAnswers).toHaveLength(1);

    // DAILY-METRICS-NONCRON-CUTOVER-A — import never writes Core `daily_metrics`;
    // the legacy `dailyMetrics` backup field is accepted but ignored/rederived.
    const importedDailyMetrics = await db
      .select()
      .from(dailyMetrics)
      .where(eq(dailyMetrics.userId, targetUserId));
    expect(importedDailyMetrics).toHaveLength(0);

    // Insights restored into the Analytics service, re-owned by the target.
    const importedInsights = await h.analyticsInsights(targetUserId);
    expect(importedInsights).toHaveLength(1);
    expect(importedInsights[0]).toMatchObject({ userId: targetUserId, ruleKey: "R1" });
    expect(await h.analyticsInsights(sourceUserId)).toHaveLength(0);

    // Core program_days / tasks stayed empty for the target — Planner owns them.
    const [{ d, t }] = await db.execute<{ d: number; t: number }>(sql`
      select
        (select count(*) from program_days where user_id = ${targetUserId})::int as d,
        (select count(*) from tasks where user_id = ${targetUserId})::int as t
    `);
    expect({ d: Number(d), t: Number(t) }).toEqual({ d: 0, t: 0 });
  }, 60_000);

  it("hedef hesapta zaten veri varsa içe aktarımı reddeder, hiçbir şey silmez", async () => {
    if (!dbAvailable) return skipMessage("import — boş-hesap koruması");

    const [existingMetric] = await db
      .insert(dailyMetrics)
      .values({
        userId: targetUserId,
        date: "2026-08-25",
        totalQuestions: 20,
        totalCorrect: 15,
        totalWrong: 5,
        totalBlank: 0,
        studyMinutes: 45,
        streak: 1,
        perSubject: {},
      })
      .returning({ id: dailyMetrics.id });

    const fakeExport = {
      version: 3 as const,
      exportedAt: new Date().toISOString(),
      settings: [],
      userTopicProgress: [],
      programDays: [],
      tasks: [],
      studySessions: [],
      exams: [],
      examSubjectResults: [],
      examTopicResults: [],
      wrongAnswers: [],
      srItems: [],
      srReviews: [],
      insights: [],
      dailyMetrics: [],
    };

    await expect(
      withRlsDb(targetUserId, (tx) => importDataJsonCore(tx, targetUserId, fakeExport, h.token(targetUserId))),
    ).rejects.toThrow(/boş bir hesapta/);

    const stillThere = await db.select().from(dailyMetrics).where(eq(dailyMetrics.userId, targetUserId));
    expect(stillThere).toHaveLength(1);
    expect(stillThere[0].id).toBe(existingMetric.id);
  }, 30_000);

  it("eski (v1) export'taki topics satırlarından user_topic_progress türetir", async () => {
    if (!dbAvailable) return skipMessage("import — legacy (v1) backward compatibility");

    const [{ id: topicId }] = await pickTopicFixtures(1);
    const [otherTopic] = await pickTopicFixtures(1);

    const legacyExport = {
      exportedAt: new Date().toISOString(),
      settings: [],
      topics: [
        { id: topicId, isCompleted: true, masteryScore: 65, masteryComponents: { accuracy: 70, srLevel: 60, exam: null } },
        { id: otherTopic.id, isCompleted: false, masteryScore: 0, masteryComponents: null },
      ],
      programDays: [],
      tasks: [],
      studySessions: [],
      exams: [],
      examSubjectResults: [],
      examTopicResults: [],
      wrongAnswers: [],
      srItems: [
        {
          id: randomUUID(),
          userId: targetUserId,
          createdAt: new Date(),
          updatedAt: new Date(),
          refType: "konu" as const,
          topicId,
          wrongAnswerId: null,
          currentStep: 3,
          nextReviewDate: "2026-08-01",
          status: "aktif" as const,
          lapseCount: 0,
        },
      ],
      srReviews: [],
      insights: [],
      dailyMetrics: [],
    };

    await withRlsDb(targetUserId, (tx) =>
      importDataJsonCore(tx, targetUserId, legacyExport, h.token(targetUserId)),
    );

    const progress = await db
      .select()
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, targetUserId));
    expect(progress).toHaveLength(1);
    expect(progress[0]).toMatchObject({ topicId, isCompleted: true, masteryScore: 65 });

    const srRows = await db.select().from(srItems).where(eq(srItems.userId, targetUserId));
    expect(srRows).toHaveLength(1);
    expect(srRows[0]).toMatchObject({ refType: "konu", topicId, status: "aktif", currentStep: 3 });
  }, 30_000);
});
