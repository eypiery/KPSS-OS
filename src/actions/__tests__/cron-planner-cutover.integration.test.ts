import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  closeYesterdayIfNeeded,
  getPendingWorkItems,
  PER_USER_CATCHUP_LIMIT,
  processWorkItems,
  runFullNightlyClosing,
} from "@/application/cron";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  skipMessage,
  tryConnect,
} from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

let h: CronHarness;
let userId: string;
let dbAvailable = false;
let today = "";
let yesterday = "";

async function clearUser(uid: string) {
  await h.clearAnalyticsUser(uid);
  await h.clearPlannerUser(uid);
  await h.clearSettingsUser(uid);
  h.resetProgressUser(uid);
}

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  h = await startCronHarness();
  const now = new Date();
  today = now.toISOString().slice(0, 10);
  const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  yesterday = y.toISOString().slice(0, 10);
});

afterAll(async () => {
  if (h) await h.close();
});

beforeEach(async () => {
  if (!dbAvailable) return;
  userId = await createTestAuthUser();
  await clearUser(userId);
  await h.seedPlannerProgram(userId, [
    { date: yesterday, dayNumber: 1, isBuffer: true },
    { date: today, dayNumber: 2 },
  ]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (userId) {
    await clearUser(userId);
    await deleteTestAuthUser(userId).catch(() => {});
  }
});

describe("PLANNER-CUTOVER-CLOSE-A: nightly cron over the live service path", () => {
  it("getPendingWorkItems returns users whose program is not closed through yesterday", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — getPendingWorkItems");

    const items = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50);
    expect(items.some((i) => i.userId === userId)).toBe(true);

    await processWorkItems(items.filter((i) => i.userId === userId));

    const pendingAfter = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50);
    expect(pendingAfter.some((i) => i.userId === userId)).toBe(false);

    // idempotent
    await processWorkItems(
      (await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50)).filter((i) => i.userId === userId),
    );
  }, 45_000);

  it("nightly closing executes safely with Planner task state + Progress question totals", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — nightly closing");

    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      {
        date: yesterday,
        dayNumber: 1,
        tasks: [
          { type: "konu_calisma", title: "Konu", status: "tamamlandi" },
          { type: "soru_cozumu", title: "Sorular", targetQuestions: 40, subjectKey: "turkce" },
        ],
      },
      { date: today, dayNumber: 2 },
    ]);
    await h.seedProgressSession(userId, { date: yesterday, questionCount: 25, correct: 20, wrong: 5, blank: 0 });

    await expect(runFullNightlyClosing(userId)).resolves.toBeUndefined();
  }, 45_000);

  it("SR-debt buffer block is appended to the Planner buffer day (idempotent)", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — SR-debt buffer");

    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      { date: yesterday, dayNumber: 1 },
      { date: today, dayNumber: 2, isBuffer: true },
    ]);

    vi.spyOn(settingsServiceClient, "systemGetSettings").mockResolvedValue({
      userId,
      examDate: "2026-10-04",
      targetNetTotal: 90,
      targetNets: {},
      dailyReviewCap: 40,
      srDebtThreshold: 2,
      theme: "dark",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await h.seedProgressSrItems(userId, {
      nextReviewDate: yesterday,
      count: 4,
    });

    await runFullNightlyClosing(userId);
    await runFullNightlyClosing(userId);

    const overview = await plannerServiceClient.systemGetProgramOverview(userId);
    const buffer = overview.days.find((dd) => dd.isBuffer)!;
    const range = await plannerServiceClient.systemGetRangeTasks(userId, buffer.date, buffer.date);
    const blocks = range.filter((tk) => tk.title === "Tekrar Temizleme Bloğu");
    expect(blocks).toHaveLength(1);
  }, 45_000);

  it("R8 carry-blocked insight is driven by the Planner service", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — R8 carry-blocked");

    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      {
        date: yesterday,
        dayNumber: 1,
        tasks: [{ type: "tekrar", title: "Tıkanmış görev", status: "bekliyor", carryCount: 2 }],
      },
      { date: today, dayNumber: 2 },
    ]);

    await runFullNightlyClosing(userId);

    const active = (await h.analyticsInsights(userId)).filter((i) => i.status === "aktif");
    expect(active.some((r) => r.ruleKey === "R8")).toBe(true);
  }, 45_000);

  it("Planner outage fails the step safely — no crash, no fallback", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — Planner outage");

    process.env.PLANNER_API_BASE_URL = "http://127.0.0.1:1";
    try {
      await expect(getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50)).rejects.toThrow();
      await expect(runFullNightlyClosing(userId)).resolves.toBeUndefined();
    } finally {
      process.env.PLANNER_API_BASE_URL = h.plannerBaseUrl;
    }
  }, 45_000);

  it("closeYesterdayIfNeeded seals yesterday through the Planner service and is a no-op afterwards", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — closeYesterdayIfNeeded");

    await closeYesterdayIfNeeded(userId);
    const first = await plannerServiceClient.systemGetProgramOverview(userId);
    expect(first.days.find((dd) => dd.date === yesterday)!.closedAt).not.toBeNull();

    await closeYesterdayIfNeeded(userId); // no throw, no double work
  }, 45_000);
});
