import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { insights, settings, srItems, studySessions, tasks, userTopicProgress } from "@/db/schema";
import {
  closeYesterdayIfNeeded,
  getPendingWorkItems,
  getRefreshCandidates,
  PER_USER_CATCHUP_LIMIT,
  refreshUserState,
  runFullNightlyClosing,
} from "@/application/cron";
import { setTopicCompletedCore } from "@/application/topics";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * Implementation Plan S2 — the Core-domain half of the nightly cron
 * (`stepMastery` / R9 dirty detection, `getRefreshCandidates`, SR / mastery
 * invalidation triggers). The Planner-owned half (carryover / seal / snapshot /
 * backlog discovery / SR-debt buffer / R7-R8 insight inputs) is proven against
 * the live service path in `cron-planner-cutover.integration.test.ts`.
 *
 * PLANNER-CUTOVER-CLOSE-A — the cron reaches the Planner service over HTTP, so a
 * real in-process planner-api (+ progress-api) is booted for the whole file. The
 * shared users get a 3-day Planner program (yesterday / today / buffer) so
 * `runFullNightlyClosing` has something to close.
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
    await db.delete(insights).where(eq(insights.userId, id));
    await db.delete(studySessions).where(eq(studySessions.userId, id));
    await db.delete(srItems).where(eq(srItems.userId, id));
    await db.delete(tasks).where(eq(tasks.userId, id));
    await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, id));
    await db.delete(settings).where(eq(settings.userId, id));
    await h.clearPlannerUser(id);
  }
});

async function cleanupUser(id: string) {
  await db.delete(insights).where(eq(insights.userId, id));
  await db.delete(studySessions).where(eq(studySessions.userId, id));
  await db.delete(srItems).where(eq(srItems.userId, id));
  await db.delete(tasks).where(eq(tasks.userId, id));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, id));
  await db.delete(settings).where(eq(settings.userId, id));
  await h.clearPlannerUser(id).catch(() => {});
}

describe("runFullNightlyClosing — hakimiyet (adım 3, Core)", () => {
  it("son-50-soru doğruluğunu ve SR seviyesini mastery.ts ile hesaplayıp konuya yazar", async () => {
    if (!dbAvailable) return skipMessage("cron hakimiyet");

    const [topic] = await pickTopicFixtures(1);
    await db.insert(studySessions).values({
      userId,
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });

    await runFullNightlyClosing(userId);

    const [updated] = await db
      .select({ masteryScore: userTopicProgress.masteryScore, masteryComponents: userTopicProgress.masteryComponents })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(updated.masteryScore).toBe(50);
    expect(updated.masteryComponents).toMatchObject({ accuracy: 80, srLevel: 0, exam: null });
  }, 45_000);
});

describe("closeYesterdayIfNeeded — telafi ağır adımı (hakimiyet) atlar", () => {
  it("Planner günü mühürlenir ama Core user_topic_progress gerçek hesaplama almaz", async () => {
    if (!dbAvailable) return skipMessage("telafi hafif-adım yolu");

    const [topic] = await pickTopicFixtures(1);
    await db.insert(studySessions).values({
      userId,
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 10,
      wrong: 0,
      blank: 0,
    });

    await closeYesterdayIfNeeded(userId);

    const overview = await plannerServiceClient.systemGetProgramOverview(userId);
    expect(overview.days.find((dd) => dd.date === yesterday)!.closedAt).not.toBeNull();

    // Telafi `refreshUserState`/`stepMastery`'yi çağırmaz — trigger'ın bıraktığı
    // stub satır (mastery_calculated_at NULL) gerçek bir hesaplama DEĞİL.
    const [progressRow] = await db
      .select({
        masteryCalculatedAt: userTopicProgress.masteryCalculatedAt,
        masteryScore: userTopicProgress.masteryScore,
      })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(progressRow.masteryCalculatedAt).toBeNull();
    expect(progressRow.masteryScore).toBe(0);
  }, 45_000);
});

describe("cross-user izolasyon — eşzamanlı kullanıcıların hakimiyeti karışmaz", () => {
  it("iki kullanıcının runFullNightlyClosing'i paralel çalışır; user_topic_progress sızmaz", async () => {
    if (!dbAvailable) return skipMessage("cron — eşzamanlı iki kullanıcı");

    const [topicForA, topicForB] = await pickTopicFixtures(2);

    await db.insert(studySessions).values({
      userId,
      subjectId: topicForA.subjectId,
      topicId: topicForA.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });
    await db.insert(studySessions).values({
      userId: otherUserId,
      subjectId: topicForB.subjectId,
      topicId: topicForB.id,
      questionCount: 10,
      correct: 4,
      wrong: 6,
      blank: 0,
    });

    await Promise.all([runFullNightlyClosing(userId), runFullNightlyClosing(otherUserId)]);

    const [aMastery] = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicForA.id)));
    const [bMastery] = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, otherUserId), eq(userTopicProgress.topicId, topicForB.id)));
    expect(aMastery.masteryScore).toBe(50);
    expect(bMastery.masteryScore).toBe(25);

    const aOnBTopic = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicForB.id)));
    expect(aOnBTopic).toHaveLength(0);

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
    const rows = await db.select().from(userTopicProgress).where(eq(userTopicProgress.userId, userId));
    expect(rows).toHaveLength(0);
  }, 30_000);

  it("B — Historical ama değişmemiş: girdi değişmemiş konular yeniden yazılmaz", async () => {
    if (!dbAvailable) return skipMessage("R9 historical unchanged");

    const historicalTopics = await pickTopicFixtures(5);
    for (const topic of historicalTopics) {
      await db.insert(studySessions).values({
        userId,
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 8,
        wrong: 2,
        blank: 0,
      });
    }
    await refreshUserState(userId);

    const before = await db
      .select({
        topicId: userTopicProgress.topicId,
        masteryCalculatedAt: userTopicProgress.masteryCalculatedAt,
        masteryScore: userTopicProgress.masteryScore,
      })
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, userId));
    expect(before).toHaveLength(5);
    for (const row of before) expect(row.masteryCalculatedAt).not.toBeNull();

    await refreshUserState(userId);

    const after = await db
      .select({
        topicId: userTopicProgress.topicId,
        masteryCalculatedAt: userTopicProgress.masteryCalculatedAt,
        masteryScore: userTopicProgress.masteryScore,
      })
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, userId));
    expect(after).toHaveLength(5);

    const beforeByTopic = new Map(before.map((r) => [r.topicId, r]));
    for (const row of after) {
      const prev = beforeByTopic.get(row.topicId)!;
      expect(row.masteryCalculatedAt?.getTime()).toBe(prev.masteryCalculatedAt?.getTime());
      expect(row.masteryScore).toBe(prev.masteryScore);
    }
  }, 30_000);

  it("C — İki dirty konu: yalnız yeni aktiviteli konular candidate olur", async () => {
    if (!dbAvailable) return skipMessage("R9 two dirty");

    const allTopics = await pickTopicFixtures(7);
    const cleanTopics = allTopics.slice(0, 5);
    const dirtyTopics = allTopics.slice(5, 7);

    for (const topic of cleanTopics) {
      await db.insert(studySessions).values({
        userId,
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 8,
        wrong: 2,
        blank: 0,
      });
    }
    await refreshUserState(userId);

    const beforeClean = await db
      .select({ topicId: userTopicProgress.topicId, masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, userId));
    expect(beforeClean).toHaveLength(5);

    for (const topic of dirtyTopics) {
      await db.insert(studySessions).values({
        userId,
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 6,
        wrong: 4,
        blank: 0,
      });
    }
    await refreshUserState(userId);

    const after = await db
      .select({ topicId: userTopicProgress.topicId, masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, userId));
    expect(after).toHaveLength(7);

    const afterByTopic = new Map(after.map((r) => [r.topicId, r]));
    const beforeByTopic = new Map(beforeClean.map((r) => [r.topicId, r]));
    for (const topic of cleanTopics) {
      expect(afterByTopic.get(topic.id)?.masteryCalculatedAt?.getTime()).toBe(
        beforeByTopic.get(topic.id)?.masteryCalculatedAt?.getTime(),
      );
    }
    for (const topic of dirtyTopics) {
      expect(afterByTopic.get(topic.id)?.masteryCalculatedAt).not.toBeNull();
      expect(beforeByTopic.has(topic.id)).toBe(false);
    }
  }, 30_000);
});

describe("study_sessions DELETE → trg_ss_invalidate_mastery (migration 0025)", () => {
  it("bir konunun TEK study_sessions'ı silinince mastery_calculated_at NULL olur; refresh 0'a yeniden hesaplar", async () => {
    if (!dbAvailable) return skipMessage("study-session delete invalidation");

    const [topic] = await pickTopicFixtures(1);
    const [session] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 20, correct: 16, wrong: 4, blank: 0 })
      .returning({ id: studySessions.id });

    await refreshUserState(userId);

    let [row] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt, masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(row.masteryCalculatedAt).not.toBeNull();
    expect(row.masteryScore).toBe(50);

    await db.delete(studySessions).where(eq(studySessions.id, session.id));

    [row] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt, masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(row.masteryCalculatedAt).toBeNull();

    await refreshUserState(userId);

    [row] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt, masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(row.masteryCalculatedAt).not.toBeNull();
    expect(row.masteryScore).toBe(0);
  }, 30_000);

  it("cross-user izolasyon: A'nın study_session silmesi yalnız A'nın mastery_calculated_at'ini sıfırlar", async () => {
    if (!dbAvailable) return skipMessage("study-session delete invalidation — cross-user izolasyon");

    const [topic] = await pickTopicFixtures(1);
    const [sessionA] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 20, correct: 16, wrong: 4, blank: 0 })
      .returning({ id: studySessions.id });
    await db.insert(studySessions).values({
      userId: otherUserId,
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 20,
      correct: 16,
      wrong: 4,
      blank: 0,
    });

    await refreshUserState(userId);
    await refreshUserState(otherUserId);

    const [beforeB] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, otherUserId), eq(userTopicProgress.topicId, topic.id)));
    expect(beforeB.masteryCalculatedAt).not.toBeNull();

    await withRlsDb(userId, (tx) => tx.delete(studySessions).where(eq(studySessions.id, sessionA.id)));

    const [afterA] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(afterA.masteryCalculatedAt).toBeNull();

    const [afterB] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, otherUserId), eq(userTopicProgress.topicId, topic.id)));
    expect(afterB.masteryCalculatedAt?.getTime()).toBe(beforeB.masteryCalculatedAt?.getTime());
  }, 30_000);
});

describe("setTopicCompletedCore — mastery_calculated_at'a dokunmaz", () => {
  it("isCompleted güncellemesi mastery watermark'ını bozmaz", async () => {
    if (!dbAvailable) return skipMessage("setTopicCompletedCore mastery watermark");

    const [topic] = await pickTopicFixtures(1);
    await db.insert(studySessions).values({
      userId,
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });
    await db
      .insert(srItems)
      .values({ userId, refType: "konu", topicId: topic.id, currentStep: 1, nextReviewDate: today, status: "aktif" });
    await refreshUserState(userId);

    const [before] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(before.masteryCalculatedAt).not.toBeNull();

    await withRlsDb(userId, (tx) => setTopicCompletedCore(tx, userId, topic.id));

    const [after] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt, isCompleted: userTopicProgress.isCompleted })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(after.isCompleted).toBe(true);
    expect(after.masteryCalculatedAt?.getTime()).toBe(before.masteryCalculatedAt?.getTime());
  }, 30_000);
});

describe("konu SR transition → dirty detection", () => {
  it("aktif→kalici geçişi mastery'yi dirty yapar", async () => {
    if (!dbAvailable) return skipMessage("SR transition dirty detection");

    const [topic] = await pickTopicFixtures(1);
    await db.insert(studySessions).values({
      userId,
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });
    const [srItem] = await db
      .insert(srItems)
      .values({ userId, refType: "konu", topicId: topic.id, currentStep: 1, nextReviewDate: today, status: "aktif" })
      .returning({ id: srItems.id });

    await refreshUserState(userId);

    const [before] = await db
      .select({ masteryScore: userTopicProgress.masteryScore, masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(before.masteryScore).toBe(58);

    await db.update(srItems).set({ status: "kalici" }).where(eq(srItems.id, srItem.id));

    await refreshUserState(userId);

    const [after] = await db
      .select({ masteryScore: userTopicProgress.masteryScore, masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(after.masteryScore).toBe(88);
    expect(after.masteryCalculatedAt!.getTime()).toBeGreaterThan(before.masteryCalculatedAt!.getTime());
  }, 30_000);
});

describe("refreshUserState — programı bitmiş kullanıcı", () => {
  it("pending closeSingleDay work item'ı olmayan kullanıcı yine refresh adayı olur ve refresh alır", async () => {
    if (!dbAvailable) return skipMessage("refresh program sonrası");

    const endedUserId = await createTestAuthUser();
    await db.insert(settings).values({ userId: endedUserId, targetNetTotal: "80.00", targetNets: {} });

    try {
      const candidates = await getRefreshCandidates({ priorityLimit: 1000, totalLimit: 1000 });
      expect(candidates).toContain(endedUserId);

      // no Planner program for this user -> never a pending closure
      const pending = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 1000);
      expect(pending.some((i) => i.userId === endedUserId)).toBe(false);

      const [topic] = await pickTopicFixtures(1);
      await db.insert(studySessions).values({
        userId: endedUserId,
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 9,
        wrong: 1,
        blank: 0,
      });

      const { ok } = await refreshUserState(endedUserId);
      expect(ok).toBe(true);

      const progress = await db.select().from(userTopicProgress).where(eq(userTopicProgress.userId, endedUserId));
      expect(progress).toHaveLength(1);
    } finally {
      await cleanupUser(endedUserId);
      await deleteTestAuthUser(endedUserId).catch(() => {});
    }
  }, 30_000);
});
