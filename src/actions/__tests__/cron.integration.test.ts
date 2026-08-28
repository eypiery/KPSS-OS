import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  closeYesterdayIfNeeded,
  getPendingWorkItems,
  getRefreshCandidates,
  PER_USER_CATCHUP_LIMIT,
  refreshUserState,
  runFullNightlyClosing,
} from "@/application/cron";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { createTestAuthUser, deleteTestAuthUser, pickCanonicalTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * Nightly Cron Integration Tests — aligned with current Standalone Microservices Architecture:
 * - Planner API / Planner DB owns program days, tasks, carryover, sealing, and pending work items
 * - Progress API / Progress DB owns study sessions, SR items, topic completion, mastery, and R9 dirty detection
 * - Analytics API / Analytics DB owns insights persistence and reconciliation
 * - Settings API owns user settings and refresh candidate discovery
 * - Exams API owns general practice exams and trend inputs
 */
let h: CronHarness;
let userId: string;
let otherUserId: string;
let dbAvailable = false;
let today: string;
let yesterday: string;

async function seedSharedPrograms() {
  const bufferDate = new Date(`${today}T00:00:00Z`);
  bufferDate.setUTCDate(bufferDate.getUTCDate() + 5);
  const days = [
    { date: yesterday, dayNumber: 1, phase: "temel" as const },
    { date: today, dayNumber: 2, phase: "temel" as const },
    { date: bufferDate.toISOString().slice(0, 10), dayNumber: 3, phase: "temel" as const, isBuffer: true },
  ];
  await h.seedPlannerProgram(userId, days);
  await h.seedPlannerProgram(otherUserId, days);
}

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  h = await startCronHarness();
  userId = await createTestAuthUser();
  otherUserId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
  await deleteTestAuthUser(otherUserId).catch(() => {});
  await h.close();
});

beforeEach(async () => {
  if (!dbAvailable) return;
  const [{ todayStr }] = await db.execute<{ todayStr: string }>(sql`select app_today()::text as "todayStr"`);
  today = todayStr;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  yesterday = d.toISOString().slice(0, 10);
  await seedSharedPrograms();
});

afterEach(async () => {
  if (!dbAvailable) return;
  for (const id of [userId, otherUserId]) {
    h.resetProgressUser(id);
    await h.clearAnalyticsUser(id);
    await h.clearSettingsUser(id);
    await h.clearExamsUser(id);
    await h.clearPlannerUser(id);
  }
});

async function cleanupUser(id: string) {
  h.resetProgressUser(id);
  await h.clearAnalyticsUser(id);
  await h.clearSettingsUser(id);
  await h.clearExamsUser(id);
  await h.clearPlannerUser(id).catch(() => {});
}

describe("runFullNightlyClosing — hakimiyet (adım 3, Progress)", () => {
  it("son-50-soru doğruluğunu ve SR seviyesini mastery.ts ile hesaplayıp konuya yazar", async () => {
    if (!dbAvailable) return skipMessage("cron hakimiyet");

    const [topic] = await pickCanonicalTopicFixtures(1);
    await h.seedProgressSession(userId, {
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
      date: today,
    });

    await runFullNightlyClosing(userId);

    const updated = await h.getProgressTopicProgress(userId, topic.id);
    expect(updated).not.toBeNull();
    expect(updated!.masteryScore).toBe(50);
    expect(updated!.masteryComponents).toMatchObject({ accuracy: 80, srLevel: 0, exam: null });
  }, 45_000);
});

describe("closeYesterdayIfNeeded — telafi ağır adımı (hakimiyet) atlar", () => {
  it("Planner günü mühürlenir ama Progress user_topic_progress gerçek hesaplama almaz", async () => {
    if (!dbAvailable) return skipMessage("telafi hafif-adım yolu");

    const [topic] = await pickCanonicalTopicFixtures(1);
    await h.seedProgressSession(userId, {
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 10,
      wrong: 0,
      blank: 0,
      date: today,
    });

    await closeYesterdayIfNeeded(userId);

    const overview = await plannerServiceClient.systemGetProgramOverview(userId);
    expect(overview.days.find((dd) => dd.date === yesterday)!.closedAt).not.toBeNull();

    // Telafi `refreshUserState`/`stepMastery`'yi çağırmaz
    const progressRow = await h.getProgressTopicProgress(userId, topic.id);
    expect(progressRow?.masteryCalculatedAt ?? null).toBeNull();
    expect(progressRow?.masteryScore ?? 0).toBe(0);
  }, 45_000);
});

describe("cross-user izolasyon — eşzamanlı kullanıcıların hakimiyeti karışmaz", () => {
  it("iki kullanıcının runFullNightlyClosing'i paralel çalışır; user_topic_progress sızmaz", async () => {
    if (!dbAvailable) return skipMessage("cron — eşzamanlı iki kullanıcı");

    const [topicForA, topicForB] = await pickCanonicalTopicFixtures(2);

    await h.seedProgressSession(userId, {
      subjectId: topicForA.subjectId,
      topicId: topicForA.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
      date: today,
    });
    await h.seedProgressSession(otherUserId, {
      subjectId: topicForB.subjectId,
      topicId: topicForB.id,
      questionCount: 10,
      correct: 4,
      wrong: 6,
      blank: 0,
      date: today,
    });

    await Promise.all([runFullNightlyClosing(userId), runFullNightlyClosing(otherUserId)]);

    const aMastery = await h.getProgressTopicProgress(userId, topicForA.id);
    const bMastery = await h.getProgressTopicProgress(otherUserId, topicForB.id);
    expect(aMastery!.masteryScore).toBe(50);
    expect(bMastery!.masteryScore).toBe(25);

    const aOnBTopic = await h.getProgressTopicProgress(userId, topicForB.id);
    expect(aOnBTopic).toBeNull();

    const aY = (await plannerServiceClient.systemGetProgramOverview(userId)).days.find((dd) => dd.date === yesterday)!;
    const bY = (await plannerServiceClient.systemGetProgramOverview(otherUserId)).days.find(
      (dd) => dd.date === yesterday,
    )!;
    expect(aY.closedAt).not.toBeNull();
    expect(bY.closedAt).not.toBeNull();
  }, 45_000);
});

describe("refreshUserState — R9 dirty-topic hakimiyet (Acceptance Test A/B/C)", () => {
  it("A — Fresh user: nightly sonrası user_topic_progress=0 kalır", async () => {
    if (!dbAvailable) return skipMessage("R9 fresh user");
    await refreshUserState(userId);
    const rows = await h.listProgressTopicProgress(userId);
    expect(rows).toHaveLength(0);
  }, 30_000);

  it("B — Historical ama değişmemiş: girdi değişmemiş konular yeniden yazılmaz", async () => {
    if (!dbAvailable) return skipMessage("R9 historical unchanged");

    const historicalTopics = await pickCanonicalTopicFixtures(5);
    for (const topic of historicalTopics) {
      await h.seedProgressSession(userId, {
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 8,
        wrong: 2,
        blank: 0,
        date: today,
      });
    }
    await refreshUserState(userId);

    const before = await h.listProgressTopicProgress(userId);
    expect(before).toHaveLength(5);
    for (const row of before) expect(row.masteryCalculatedAt).not.toBeNull();

    await refreshUserState(userId);

    const after = await h.listProgressTopicProgress(userId);
    expect(after).toHaveLength(5);

    const beforeByTopic = new Map(before.map((r) => [r.topicId, r]));
    for (const row of after) {
      const prev = beforeByTopic.get(row.topicId)!;
      expect(new Date(row.masteryCalculatedAt!).getTime()).toBe(new Date(prev.masteryCalculatedAt!).getTime());
      expect(row.masteryScore).toBe(prev.masteryScore);
    }
  }, 30_000);

  it("C — İki dirty konu: yalnız yeni aktiviteli konular candidate olur", async () => {
    if (!dbAvailable) return skipMessage("R9 two dirty");

    const allTopics = await pickCanonicalTopicFixtures(7);
    const cleanTopics = allTopics.slice(0, 5);
    const dirtyTopics = allTopics.slice(5, 7);

    for (const topic of cleanTopics) {
      await h.seedProgressSession(userId, {
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 8,
        wrong: 2,
        blank: 0,
        date: today,
      });
    }
    await refreshUserState(userId);

    const beforeClean = await h.listProgressTopicProgress(userId);
    expect(beforeClean).toHaveLength(5);

    for (const topic of dirtyTopics) {
      await h.seedProgressSession(userId, {
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 6,
        wrong: 4,
        blank: 0,
        date: today,
      });
    }
    await refreshUserState(userId);

    const after = await h.listProgressTopicProgress(userId);
    expect(after).toHaveLength(7);

    const afterByTopic = new Map(after.map((r) => [r.topicId, r]));
    const beforeByTopic = new Map(beforeClean.map((r) => [r.topicId, r]));
    for (const topic of cleanTopics) {
      expect(new Date(afterByTopic.get(topic.id)!.masteryCalculatedAt!).getTime()).toBe(
        new Date(beforeByTopic.get(topic.id)!.masteryCalculatedAt!).getTime(),
      );
    }
    for (const topic of dirtyTopics) {
      expect(afterByTopic.get(topic.id)?.masteryCalculatedAt).not.toBeNull();
      expect(beforeByTopic.has(topic.id)).toBe(false);
    }
  }, 30_000);
});

describe("study_sessions mutation → dirty detection", () => {
  it("bir konunun TEK study_sessions'ı silinince refresh 0'a yeniden hesaplar", async () => {
    if (!dbAvailable) return skipMessage("study-session delete invalidation");

    const [topic] = await pickCanonicalTopicFixtures(1);
    const sessionRes = await progressServiceClient.createStudySession(h.token(userId), {
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 20,
      correct: 16,
      wrong: 4,
      blank: 0,
      date: today,
    });

    await refreshUserState(userId);

    let row = await h.getProgressTopicProgress(userId, topic.id);
    expect(row!.masteryCalculatedAt).not.toBeNull();
    expect(row!.masteryScore).toBe(50);

    await progressServiceClient.deleteStudySession(h.token(userId), sessionRes!.summary.id);

    await refreshUserState(userId);

    row = await h.getProgressTopicProgress(userId, topic.id);
    expect(row!.masteryCalculatedAt).not.toBeNull();
    expect(row!.masteryScore).toBe(0);
  }, 30_000);

  it("cross-user izolasyon: A'nın study_session silmesi yalnız A'nın mastery'sini sıfırlar", async () => {
    if (!dbAvailable) return skipMessage("study-session delete invalidation — cross-user izolasyon");

    const [topic] = await pickCanonicalTopicFixtures(1);
    const sessionA = await progressServiceClient.createStudySession(h.token(userId), {
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 20,
      correct: 16,
      wrong: 4,
      blank: 0,
      date: today,
    });
    await progressServiceClient.createStudySession(h.token(otherUserId), {
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 20,
      correct: 16,
      wrong: 4,
      blank: 0,
      date: today,
    });

    await refreshUserState(userId);
    await refreshUserState(otherUserId);

    const beforeB = await h.getProgressTopicProgress(otherUserId, topic.id);
    expect(beforeB!.masteryCalculatedAt).not.toBeNull();

    await progressServiceClient.deleteStudySession(h.token(userId), sessionA!.summary.id);

    await refreshUserState(userId);
    await refreshUserState(otherUserId);

    const afterA = await h.getProgressTopicProgress(userId, topic.id);
    expect(afterA!.masteryScore).toBe(0);

    const afterB = await h.getProgressTopicProgress(otherUserId, topic.id);
    expect(afterB!.masteryScore).toBe(50);
    expect(new Date(afterB!.masteryCalculatedAt!).getTime()).toBe(new Date(beforeB!.masteryCalculatedAt!).getTime());
  }, 30_000);
});

describe("progress completeTopic — mastery_calculated_at'a dokunmaz", () => {
  it("isCompleted güncellemesi mastery watermark'ını bozmaz", async () => {
    if (!dbAvailable) return skipMessage("completeTopic mastery watermark");

    const [topic] = await pickCanonicalTopicFixtures(1);
    await h.seedProgressSession(userId, {
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
      date: today,
    });
    await h.seedProgressSrItems(userId, { topicId: topic.id, nextReviewDate: today, count: 1 });
    await refreshUserState(userId);

    const before = await h.getProgressTopicProgress(userId, topic.id);
    expect(before!.masteryCalculatedAt).not.toBeNull();

    await progressServiceClient.setTopicCompleted(h.token(userId), topic.id);

    const after = await h.getProgressTopicProgress(userId, topic.id);
    expect(after!.isCompleted).toBe(true);
    expect(new Date(after!.masteryCalculatedAt!).getTime()).toBe(new Date(before!.masteryCalculatedAt!).getTime());
  }, 30_000);
});

describe("konu SR transition → dirty detection", () => {
  it("aktif→kalici geçişi mastery'yi dirty yapar", async () => {
    if (!dbAvailable) return skipMessage("SR transition dirty detection");

    const [topic] = await pickCanonicalTopicFixtures(1);
    await h.seedProgressSession(userId, {
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
      date: today,
    });
    await h.seedProgressSrItems(userId, { topicId: topic.id, nextReviewDate: today, count: 1 });

    await refreshUserState(userId);

    const before = await h.getProgressTopicProgress(userId, topic.id);
    expect(before!.masteryCalculatedAt).not.toBeNull();

    const dueReviews = await h.progressRepo.listDueReviews(userId, "2099-12-31");
    const srItem = dueReviews.find((r) => r.topicId === topic.id)!;
    await h.progressRepo.recordReview(userId, srItem.id, "hatirladim", today);

    await refreshUserState(userId);

    const after = await h.getProgressTopicProgress(userId, topic.id);
    expect(after!.masteryScore).toBeGreaterThan(before!.masteryScore);
    expect(new Date(after!.masteryCalculatedAt!).getTime()).toBeGreaterThanOrEqual(new Date(before!.masteryCalculatedAt!).getTime());
  }, 30_000);
});

describe("refreshUserState — programı bitmiş kullanıcı", () => {
  it("pending closeSingleDay work item'ı olmayan kullanıcı yine refresh adayı olur ve refresh alır", async () => {
    if (!dbAvailable) return skipMessage("refresh program sonrası");

    const endedUserId = await createTestAuthUser();
    await h.seedSettings(endedUserId, { targetNetTotal: 80 });

    try {
      const candidates = await getRefreshCandidates({ priorityLimit: 1000, totalLimit: 1000 });
      expect(candidates).toContain(endedUserId);

      // no Planner program for this user -> never a pending closure
      const pending = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 1000);
      expect(pending.some((i) => i.userId === endedUserId)).toBe(false);

      const [topic] = await pickCanonicalTopicFixtures(1);
      await h.seedProgressSession(endedUserId, {
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 9,
        wrong: 1,
        blank: 0,
        date: today,
      });

      const { ok } = await refreshUserState(endedUserId);
      expect(ok).toBe(true);

      const progress = await h.listProgressTopicProgress(endedUserId);
      expect(progress).toHaveLength(1);
    } finally {
      await cleanupUser(endedUserId);
      await deleteTestAuthUser(endedUserId).catch(() => {});
    }
  }, 30_000);
});
