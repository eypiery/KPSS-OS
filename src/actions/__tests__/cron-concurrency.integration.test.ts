import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { refreshUserState } from "@/application/cron";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

let dbAvailable = false;
let h: CronHarness;

describe("Cron Concurrency & Deduplication Integration Tests", () => {
  let userId: string;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    h = await startCronHarness();
  });

  afterAll(async () => {
    if (h) await h.close();
  });

  beforeEach(async () => {
    if (!dbAvailable) return;
    userId = await createTestAuthUser();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (userId) {
      await h.clearPlannerUser(userId);
      await h.clearSettingsUser(userId);
      h.resetProgressUser(userId);
      await deleteTestAuthUser(userId).catch(() => {});
    }
  });

  it("5 eşzamanlı refreshUserState — Planner buffer gününde tam olarak 1 'Tekrar Temizleme Bloğu'", async () => {
    if (!dbAvailable) return skipMessage("SR debt — 5 concurrent workers");

    await h.seedSettings(userId, { targetNetTotal: 90, targetNets: {}, srDebtThreshold: 0 });
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const bufferDate = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
    const bufferDateStr = bufferDate.toISOString().slice(0, 10);
    const overdueDate = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      { date: today, dayNumber: 1, phase: "temel" },
      { date: bufferDateStr, dayNumber: 2, phase: "temel", isBuffer: true },
    ]);

    const [topic] = await pickTopicFixtures(1);
    await h.seedProgressSrItems(userId, {
      topicId: topic.id,
      nextReviewDate: overdueDate,
      count: 1,
    });

    const results = await Promise.all(Array.from({ length: 5 }, () => refreshUserState(userId)));
    expect(results.every((r) => r.ok)).toBe(true);

    const range1 = await plannerServiceClient.systemGetRangeTasks(userId, bufferDateStr, bufferDateStr);
    expect(range1.filter((t) => t.title === "Tekrar Temizleme Bloğu")).toHaveLength(1);

    await refreshUserState(userId);
    const range2 = await plannerServiceClient.systemGetRangeTasks(userId, bufferDateStr, bufferDateStr);
    expect(range2.filter((t) => t.title === "Tekrar Temizleme Bloğu")).toHaveLength(1);
  }, 45_000);

  it("eşzamanlı refreshUserState — birden çok worker aynı kullanıcıyı işlerken hatasız tamamlanır", async () => {
    if (!dbAvailable) return skipMessage("concurrent refreshUserState");

    await h.seedSettings(userId, { targetNetTotal: 80 });
    const [topic] = await pickTopicFixtures(1);
    const today = new Date().toISOString().slice(0, 10);

    await h.seedProgressSession(userId, {
      date: today,
      subjectId: topic.subjectId,
      topicId: topic.id,
      questionCount: 10,
      correct: 8,
      wrong: 2,
      blank: 0,
    });

    const results = await Promise.all([
      refreshUserState(userId),
      refreshUserState(userId),
      refreshUserState(userId),
    ]);

    expect(results.every((r) => r.ok)).toBe(true);
  }, 45_000);
});
