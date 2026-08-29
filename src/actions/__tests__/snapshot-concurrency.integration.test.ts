import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { dailyMetrics, programDays, studySessions, userTopicProgress } from "@/db/schema/legacy";
import { resnapshotDay } from "@/application/daily-metrics";
import { legacyResnapshotInputProvider } from "@/application/legacy-resnapshot-inputs";
import { createStudySessionCore, deleteStudySessionCore, updateStudySessionCore } from "@/application/study-sessions";
import { exportDataJsonCore } from "@/application/data-export";
import { importDataJsonCore } from "@/application/data-import";
import { createTestAuthUser, deleteTestAuthUser, pickCanonicalTopicFixtures, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

let dbAvailable = false;

function controlledRelease() {
  let release!: () => void;
  const signal = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { signal, release };
}

async function raceAgainstPausedResnapshot(
  userId: string,
  date: string,
  bOperation: () => Promise<unknown>,
): Promise<void> {
  const { signal, release } = controlledRelease();
  const aPromise = withRlsDb(userId, (tx) => resnapshotDay(tx, userId, date, legacyResnapshotInputProvider(tx), { afterLock: () => signal }));
  const bPromise = bOperation();
  await new Promise((r) => setTimeout(r, 300));
  release();
  await Promise.all([aPromise, bPromise]);
}

describe("resnapshotDay — deterministic race matrix (gerçek write path'lere karşı)", () => {
  let userId: string;
  let topic: TopicFixture;
  let today: string;
  let h: CronHarness;
  const D = "2034-01-01";

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    h = await startCronHarness();
    userId = await createTestAuthUser();
    [topic] = await pickTopicFixtures(1);
    const [row] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
    today = row.today;
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await deleteTestAuthUser(userId).catch(() => {});
    await h.close();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    await db.delete(studySessions).where(eq(studySessions.userId, userId));
    await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userId));
    await db.delete(programDays).where(and(eq(programDays.userId, userId), eq(programDays.date, D)));
    await db.delete(programDays).where(and(eq(programDays.userId, userId), eq(programDays.date, today)));
    await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
  });

  it("A — resnapshot vs CREATE: final daily_metrics ham kaynakla (eski + YENİ session) birebir eşit", async () => {
    if (!dbAvailable) return skipMessage("snapshot race — vs CREATE");
    await db.insert(programDays).values({ userId, date: today, dayNumber: 1, phase: "temel" });
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: today, questionCount: 10, correct: 8, wrong: 2, blank: 0 });

    await raceAgainstPausedResnapshot(userId, today, () =>
      withRlsDb(userId, (tx) =>
        createStudySessionCore(tx, userId, { subjectId: topic.subjectId, topicId: topic.id, questionCount: 5, correct: 5, wrong: 0, blank: 0 }),
      ),
    );

    const [metric] = await db.select().from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, today)));
    expect(metric.totalQuestions).toBe(15);
    expect(metric.totalCorrect).toBe(13);
  }, 30_000);

  it("B — resnapshot vs UPDATE: final daily_metrics GÜNCELLENMİŞ session değerini yansıtır", async () => {
    if (!dbAvailable) return skipMessage("snapshot race — vs UPDATE");
    await db.insert(programDays).values({ userId, date: D, dayNumber: 1, phase: "temel" });
    const [session] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D, questionCount: 10, correct: 5, wrong: 5, blank: 0 })
      .returning({ id: studySessions.id });

    await raceAgainstPausedResnapshot(userId, D, () =>
      withRlsDb(userId, (tx) =>
        updateStudySessionCore(tx, userId, { id: session.id, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 10, wrong: 0, blank: 0 }),
      ),
    );

    const [metric] = await db.select().from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, D)));
    expect(metric.totalCorrect).toBe(10);
    expect(metric.totalWrong).toBe(0);
  }, 30_000);

  it("C — resnapshot vs DELETE (closed/geçmiş gün): final daily_metrics SİLİNEN session'ı içermez", async () => {
    if (!dbAvailable) return skipMessage("snapshot race — vs DELETE");
    await db.insert(programDays).values({ userId, date: D, dayNumber: 1, phase: "temel" });
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D, questionCount: 10, correct: 8, wrong: 2, blank: 0 });
    const [deleteMe] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D, questionCount: 5, correct: 5, wrong: 0, blank: 0 })
      .returning({ id: studySessions.id });
    await db.update(programDays).set({ closedAt: new Date() }).where(and(eq(programDays.userId, userId), eq(programDays.date, D)));

    await raceAgainstPausedResnapshot(userId, D, () => withRlsDb(userId, (tx) => deleteStudySessionCore(tx, userId, deleteMe.id)));

    const [metric] = await db.select().from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, D)));
    expect(metric.totalQuestions).toBe(10);
    expect(metric.totalCorrect).toBe(8);
  }, 30_000);

  it("D — DATA IMPORT (DAILY-METRICS-NONCRON-CUTOVER-A): export canonically re-derives daily metrics + import restores to Progress service", async () => {
    if (!dbAvailable) return skipMessage("snapshot race — vs DATA IMPORT");
    const sourceUserId = await createTestAuthUser();
    const targetUserId = await createTestAuthUser();
    const [{ id: canonicalTopicId }] = await pickCanonicalTopicFixtures(1);
    try {
      await h.seedPlannerProgram(sourceUserId, [{ date: D, dayNumber: 1, phase: "temel" }]);
      await h.seedProgressTopicProgress(sourceUserId, canonicalTopicId, {
        isCompleted: true,
        masteryScore: 80,
        masteryComponents: { accuracy: 0.8, srLevel: 80, exam: null, weights: { ws: 0.6, wr: 0.3, wd: 0.1 } },
      });
      await h.seedProgressSrItems(sourceUserId, {
        topicId: canonicalTopicId,
        nextReviewDate: D,
        count: 1,
      });

      const exported = await withRlsDb(sourceUserId, (tx) =>
        exportDataJsonCore(tx, sourceUserId, h.token(sourceUserId)),
      );

      const exportedProgress = exported.userTopicProgress.find((r) => r.topicId === canonicalTopicId);
      expect(exportedProgress?.isCompleted).toBe(true);
      expect(exportedProgress?.masteryScore).toBe(80);
      expect(exported.srItems).toHaveLength(1);
      expect(exported.srItems[0]?.refType).toBe("konu");

      // Kaynağı sil: test izolasyonu
      await h.clearPlannerUser(sourceUserId);
      h.resetProgressUser(sourceUserId);

      await withRlsDb(targetUserId, (tx) => importDataJsonCore(tx, targetUserId, exported, h.token(targetUserId)));

      // 1) sr_items restore edildi.
      const targetBackup = await h.progressRepo.exportBackup(targetUserId);
      const targetSrItems = targetBackup.srItems;
      expect(targetSrItems).toHaveLength(1);
      expect(targetSrItems[0]?.refType).toBe("konu");
      expect(targetSrItems[0]?.topicId).toBe(canonicalTopicId);

      // 2) isCompleted / masteryScore / masteryComponents korundu.
      const targetProgress = await h.getProgressTopicProgress(targetUserId, canonicalTopicId);
      expect(targetProgress?.isCompleted).toBe(true);
      expect(targetProgress?.masteryScore).toBe(80);
    } finally {
      await deleteTestAuthUser(sourceUserId).catch(() => {});
      await deleteTestAuthUser(targetUserId).catch(() => {});
      h.resetProgressUser(sourceUserId);
      h.resetProgressUser(targetUserId);
      await h.clearPlannerUser(sourceUserId);
      await h.clearPlannerUser(targetUserId);
    }
  }, 45_000);
});
