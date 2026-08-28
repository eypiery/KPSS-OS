import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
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
} from "@/db/schema/legacy";
import { exportDataJsonCore } from "@/application/data-export";
import { importDataJsonCore } from "@/application/data-import";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  pickCanonicalTopicFixtures,
  pickTopicFixtures,
  skipMessage,
  tryConnect,
} from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * Modern Data Export / Import Integration Tests
 * Exercises the complete multi-service backup export and restore:
 * - Planner API (program days, tasks, carry lineage, canonical subjectKey/topicKey)
 * - Settings API (user target nets, exam date, theme)
 * - Progress API (study sessions, wrong answers, SR items, topic progress)
 * - Exams API (practice exams, subject results, topic results)
 * - Analytics API (insights)
 * - Zero Core mutable domain table writes
 */
async function deleteAllForUser(uid: string) {
  h.resetProgressUser(uid);
  await h.clearAnalyticsUser(uid);
  await h.clearSettingsUser(uid);
  await h.clearExamsUser(uid);
  await h.clearPlannerUser(uid);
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
});

describe("exportDataJsonCore / importDataJsonCore — round-trip", () => {
  it("Planner + Settings + Progress + Exams + Analytics servislerini boş bir hedef hesaba doğru aktarır (carry lineage + canonical key)", async () => {
    if (!dbAvailable) return skipMessage("export/import round-trip");

    // 1. Seed Settings
    await h.seedSettings(sourceUserId, {
      examDate: "2026-10-04",
      targetNetTotal: 90,
    });

    const [{ id: topicId, subjectId }] = await pickCanonicalTopicFixtures(1);

    // 2. Seed Progress Topic Progress
    await h.seedProgressTopicProgress(sourceUserId, topicId, {
      isCompleted: true,
      masteryScore: 72,
      masteryComponents: { accuracy: 80, srLevel: 60, exam: null, weights: { ws: 0.6, wr: 0.3, wd: 0.1 } },
    });

    // 3. Seed Planner Program: original task carried day1 -> day2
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

    // 4. Seed Progress Study Session
    await h.seedProgressSession(sourceUserId, {
      date: "2026-07-15",
      subjectId,
      topicId,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });

    // 5. Seed Practice Exam
    await h.seedExam(sourceUserId, {
      date: "2026-07-20",
      name: "Deneme 1",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId, correct: 25, wrong: 4, blank: 1 }],
      topicResults: [{ topicId, correctCount: 8, wrongCount: 2, blankCount: 0 }],
    });

    // 6. Seed Progress Wrong Answer
    await h.seedProgressWrongAnswer(sourceUserId, {
      subjectId,
      topicId,
      difficulty: "orta",
      mistakeReason: "dikkat_hatasi",
      correctReasoning: "Test",
    });

    // 7. Seed Progress SR Items
    await h.seedProgressSrItems(sourceUserId, {
      topicId,
      nextReviewDate: "2026-08-01",
      count: 1,
    });

    // 8. Seed Analytics Insight
    await h.seedAnalyticsInsight(sourceUserId, { title: "Test içgörü", body: "Test gövde", ruleKey: "R1" });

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
    expect(exported.srItems.length).toBeGreaterThanOrEqual(1);
    expect(exported.insights).toHaveLength(1);
    expect(exported.insights[0]).toMatchObject({ ruleKey: "R1", title: "Test içgörü" });
    expect(exported.dailyMetrics).toHaveLength(2);

    // Wipe source across services (ids are preserved in backup)
    await deleteAllForUser(sourceUserId);

    // --- import to target ---
    await withRlsDb(targetUserId, (tx) =>
      importDataJsonCore(tx, targetUserId, exported, h.token(targetUserId)),
    );

    // 1. Verify Planner program restored
    const restored = await plannerServiceClient.getProgramOverview(h.token(targetUserId));
    expect(restored.totalDays).toBe(2);
    const day2 = await plannerServiceClient.getProgramDay(h.token(targetUserId), 2);
    const carried = day2!.tasks.find((t) => t.carriedFromTaskId !== null);
    expect(carried?.carriedFromTaskId).toBe(originalTaskId);
    expect(carried?.carryCount).toBe(1);

    // 2. Verify Settings restored
    const targetSettings = await settingsServiceClient.getSettings(h.token(targetUserId));
    expect(targetSettings?.targetNetTotal).toBe(90);

    // 3. Verify Progress restored
    const importedProgress = await h.getProgressTopicProgress(targetUserId, topicId);
    expect(importedProgress).toMatchObject({ topicId, isCompleted: true, masteryScore: 72 });

    const importedWrongAnswers = await progressServiceClient.listWrongAnswers(h.token(targetUserId));
    expect(importedWrongAnswers?.items).toHaveLength(1);

    // 4. Verify Exams restored
    const importedExams = await examsServiceClient.listExams(h.token(targetUserId));
    expect(importedExams?.totalCount).toBe(1);
    expect(importedExams?.items[0].name).toBe("Deneme 1");
    expect(importedExams?.items[0].totalNet).toBe(24);

    // 5. Verify Analytics restored
    const importedInsights = await h.analyticsInsights(targetUserId);
    expect(importedInsights).toHaveLength(1);
    expect(importedInsights[0]).toMatchObject({ userId: targetUserId, ruleKey: "R1" });
    expect(await h.analyticsInsights(sourceUserId)).toHaveLength(0);

    // 6. Verify Core DB mutable domain tables stayed 0 for target user
    const [{ d, t }] = await db.execute<{ d: number; t: number }>(sql`
      select
        (select count(*) from program_days where user_id = ${targetUserId})::int as d,
        (select count(*) from tasks where user_id = ${targetUserId})::int as t
    `);
    expect({ d: Number(d), t: Number(t) }).toEqual({ d: 0, t: 0 });

    const coreProgress = await db.select().from(userTopicProgress).where(eq(userTopicProgress.userId, targetUserId));
    expect(coreProgress).toHaveLength(0);
    const coreExams = await db.select().from(exams).where(eq(exams.userId, targetUserId));
    expect(coreExams).toHaveLength(0);
    const coreSettings = await db.select().from(settings).where(eq(settings.userId, targetUserId));
    expect(coreSettings).toHaveLength(0);
  }, 60_000);

  it("hedef hesapta zaten program verisi varsa içe aktarımı reddeder, hiçbir şey silmez", async () => {
    if (!dbAvailable) return skipMessage("import — boş-hesap koruması");

    await h.seedPlannerProgram(targetUserId, [
      { date: "2026-08-25", dayNumber: 1, tasks: [{ title: "Mevcut görev", type: "soru_cozumu" }] },
    ]);

    const fakeExport = {
      version: 3 as const,
      exportedAt: new Date().toISOString(),
      settings: [],
      userTopicProgress: [],
      programDays: [
        {
          id: randomUUID(),
          userId: targetUserId,
          date: "2026-08-26",
          dayNumber: 2,
          phase: "temel" as const,
          isBuffer: false,
          isExamDay: false,
          isRestDay: false,
          note: null,
          closedAt: null,
        },
      ],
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

    const overview = await plannerServiceClient.getProgramOverview(h.token(targetUserId));
    expect(overview.totalDays).toBe(1);
  }, 30_000);

  it("eski (v1) export'taki topics satırlarından user_topic_progress türetir ve Progress servisine aktarır", async () => {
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

    const progress = await h.listProgressTopicProgress(targetUserId);
    expect(progress).toHaveLength(1);
    expect(progress[0].isCompleted).toBe(true);
    expect(progress[0].masteryScore).toBe(65);

    const dueReviews = await h.progressRepo.listDueReviews(targetUserId, "2099-12-31");
    expect(dueReviews).toHaveLength(1);
    expect(dueReviews[0].currentStep).toBe(3);
  }, 30_000);
});
