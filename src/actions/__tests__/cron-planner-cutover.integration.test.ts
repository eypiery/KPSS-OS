import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/client";
import { dailyMetrics, settings, srItems, userTopicProgress } from "@/db/schema/legacy";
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
  pickTopicFixtures,
  skipMessage,
  tryConnect,
} from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * PLANNER-CUTOVER-CLOSE-A — the nightly cron proven through the real
 * post-cutover path: in-process planner-api over a dedicated Planner DB +
 * in-process progress-api, reached over HTTP by the production
 * `plannerServiceClient` / `progressServiceClient` singletons. Core (Supabase)
 * still owns `daily_metrics` / `settings` / `sr_items` / `user_topic_progress`;
 * INSIGHTS-CUTOVER-A moved the `insights` slice to the Analytics service, so the
 * R8 assertion reads the harness Analytics DB.
 *
 * Also asserts the Core `program_days` / `tasks` row delta stays exactly 0.
 */
let h: CronHarness;
let userId: string;
let dbAvailable = false;
let today = "";
let yesterday = "";

async function coreProgramRowCounts(uid: string) {
  const [{ d, t }] = await db.execute<{ d: number; t: number }>(sql`
    select
      (select count(*) from program_days where user_id = ${uid})::int as d,
      (select count(*) from tasks where user_id = ${uid})::int as t
  `);
  return { d: Number(d), t: Number(t) };
}

async function clearCore(uid: string) {
  await h.clearAnalyticsUser(uid);
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, uid));
  await db.delete(srItems).where(eq(srItems.userId, uid));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, uid));
  await db.delete(settings).where(eq(settings.userId, uid));
}

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  h = await startCronHarness();
  userId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await clearCore(userId).catch(() => {});
  await deleteTestAuthUser(userId).catch(() => {});
  await h.close();
});

beforeEach(async () => {
  if (!dbAvailable) return;
  const [{ t }] = await db.execute<{ t: string }>(sql`select app_today()::text as t`);
  today = t;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  yesterday = d.toISOString().slice(0, 10);

  const bufferDate = new Date(`${today}T00:00:00Z`);
  bufferDate.setUTCDate(bufferDate.getUTCDate() + 5);

  await h.seedPlannerProgram(userId, [
    { date: yesterday, dayNumber: 1, phase: "temel" },
    { date: today, dayNumber: 2, phase: "temel" },
    { date: bufferDate.toISOString().slice(0, 10), dayNumber: 3, phase: "temel", isBuffer: true },
  ]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await clearCore(userId);
  await h.clearPlannerUser(userId);
});

describe("PLANNER-CUTOVER-CLOSE-A: nightly cron over the live service path", () => {
  it("backlog discovery + carryover + seal run through the Planner service; Core program_days/tasks delta = 0", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — discovery/carry/seal");

    const before = await coreProgramRowCounts(userId);

    // a pending task on yesterday that must carry forward
    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      { date: yesterday, dayNumber: 1, tasks: [{ type: "tekrar", title: "Dünden kalan tekrar" }] },
      { date: today, dayNumber: 2 },
    ]);

    const pending = (await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50)).filter((i) => i.userId === userId);
    expect(pending.map((p) => p.closingDate)).toContain(yesterday);

    const { closed } = await processWorkItems(pending);
    expect(closed).toBeGreaterThanOrEqual(1);

    const overview = await plannerServiceClient.systemGetProgramOverview(userId);
    const y = overview.days.find((dd) => dd.date === yesterday)!;
    expect(y.closedAt).not.toBeNull();
    const todayTasks = (await plannerServiceClient.systemGetToday(userId)).programDay?.tasks ?? [];
    expect(todayTasks.some((tk) => tk.carriedFromTaskId !== null)).toBe(true);

    // idempotent
    await processWorkItems(
      (await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50)).filter((i) => i.userId === userId),
    );

    const after = await coreProgramRowCounts(userId);
    expect(after).toEqual(before);
    expect(after).toEqual({ d: 0, t: 0 });
  }, 45_000);

  it("daily_metrics resnapshot merges Planner task state + Progress question totals (zero Core program reads)", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — daily_metrics resnapshot");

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

    await runFullNightlyClosing(userId);

    const [snap] = await db
      .select()
      .from(dailyMetrics)
      .where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, yesterday)));
    expect(snap).toBeDefined();
    expect(snap.tasksTotal).toBe(2); // from the Planner service
    expect(snap.tasksCompleted).toBe(1); // from the Planner service
    expect(snap.totalQuestions).toBe(25); // from the Progress service

    expect(await coreProgramRowCounts(userId)).toEqual({ d: 0, t: 0 });
  }, 45_000);

  it("SR-debt buffer block is appended to the Planner buffer day (idempotent)", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — SR-debt buffer");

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

    for (const topic of await pickTopicFixtures(4)) {
      await db.insert(srItems).values({
        userId,
        refType: "konu",
        topicId: topic.id,
        currentStep: 1,
        nextReviewDate: yesterday,
        status: "aktif",
      });
    }

    await runFullNightlyClosing(userId);
    await runFullNightlyClosing(userId);

    const overview = await plannerServiceClient.systemGetProgramOverview(userId);
    const buffer = overview.days.find((dd) => dd.isBuffer)!;
    const range = await plannerServiceClient.systemGetRangeTasks(userId, buffer.date, buffer.date);
    const blocks = range.filter((tk) => tk.title === "Tekrar Temizleme Bloğu");
    expect(blocks).toHaveLength(1);

    expect(await coreProgramRowCounts(userId)).toEqual({ d: 0, t: 0 });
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

  it("Planner outage fails the step safely — no crash, no Core daily_metrics write, no Core fallback", async () => {
    if (!dbAvailable) return skipMessage("cron cutover — Planner outage");

    process.env.PLANNER_API_BASE_URL = "http://127.0.0.1:1";
    try {
      await expect(getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50)).rejects.toThrow();
      await expect(runFullNightlyClosing(userId)).resolves.toBeUndefined();

      const rows = await db
        .select()
        .from(dailyMetrics)
        .where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, yesterday)));
      expect(rows).toHaveLength(0);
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
    expect(await coreProgramRowCounts(userId)).toEqual({ d: 0, t: 0 });
  }, 45_000);
});
