import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { examSubjectResults, exams } from "@/db/schema/legacy";
import { getIsoWeekString } from "@/domain/insight-rules";
import { closeYesterdayIfNeeded, runFullNightlyClosing } from "@/application/cron";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  pickCanonicalTopicFixtures,
  skipMessage,
  tryConnect,
  type TopicFixture,
} from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * INSIGHT-RULE-RESTORE-A — the nightly cron's insight rules R1 / R4 / R5 / R7,
 * restored to run entirely off service APIs after the Progress residual cutover
 * gutted their Core inputs:
 *   R1 (zayıf konu)      — Progress `runCronMastery` last-50 accuracy per evaluated topic
 *   R4 (tekrar birikimi) — Progress `cron/sr-debt`
 *   R5 (davranışsal)     — Progress `cron/insight-inputs` behavioralBySubject (14d)
 *   R7 (ağırlık sapması) — Planner range target + Progress `cron/insight-inputs` actuals
 * R2/R3 (deneme trendi, still Core `exams`) and R8 (Planner) are covered as
 * regression. All produced signals still land through ONE
 * `analyticsServiceClient.systemReconcileInsights` per user/night — asserted
 * against the harness Analytics DB. Zero Core Progress / Planner DB reads.
 */
let h: CronHarness;
let userId: string;
let dbAvailable = false;
let today: string;
let yesterday: string;
let isoWeek: string;
let subjectAId: string;
let subjectBId: string;
let subjectAKey: string;
let subjectATopics: TopicFixture[];
let subjectBTopics: TopicFixture[];

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  h = await startCronHarness();
  userId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
  await h.close();
});

beforeEach(async () => {
  if (!dbAvailable) return;

  const [{ todayStr }] = await db.execute<{ todayStr: string }>(sql`select app_today()::text as "todayStr"`);
  today = todayStr;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  yesterday = d.toISOString().slice(0, 10);
  isoWeek = getIsoWeekString(new Date(`${today}T00:00:00Z`));

  const allTopics = await pickCanonicalTopicFixtures(104);
  const bySubject = new Map<string, TopicFixture[]>();
  for (const t of allTopics) {
    const list = bySubject.get(t.subjectId) ?? [];
    list.push(t);
    bySubject.set(t.subjectId, list);
  }
  const sorted = [...bySubject.entries()].sort((a, b) => b[1].length - a[1].length);
  [subjectAId, subjectATopics] = sorted[0];
  [subjectBId, subjectBTopics] = sorted[1];

  // CURRICULUM-IDENTITY-NORMALIZE-A: `pickCanonicalTopicFixtures` yields canonical
  // @kpss/curriculum keys, so the Progress `subjectId` IS the canonical subject key.
  subjectAKey = subjectAId;

  await h.clearPlannerUser(userId);
  await h.seedPlannerProgram(userId, [
    { date: yesterday, dayNumber: 1, phase: "temel" },
    { date: today, dayNumber: 2, phase: "temel" },
  ]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  h.resetProgressUser(userId);
  await h.clearAnalyticsUser(userId);
  await h.clearExamsUser(userId);
  await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, userId));
  await db.delete(exams).where(eq(exams.userId, userId));
  await h.clearPlannerUser(userId);
});

describe("INSIGHT-RULE-RESTORE-A — R1 (zayıf konu) via Progress mastery", () => {
  it("min 20 soru + doğruluk < %60 → 'aktif'; ikinci koşuda çift üretmez", async () => {
    if (!dbAvailable) return skipMessage("R1");
    const topic = subjectATopics[0];
    await h.seedProgressSession(userId, {
      date: today,
      subjectId: subjectAId,
      topicId: topic.id,
      questionCount: 25,
      correct: 10,
      wrong: 15,
    });

    await runFullNightlyClosing(userId);

    let r1 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R1" && x.topicId === topic.id);
    expect(r1).toHaveLength(1);
    expect(r1[0]).toMatchObject({ severity: "uyari", type: "zayif_konu", status: "aktif" });
    expect(r1[0].dedupeKey).toBe(`R1:topic:${topic.id}:${isoWeek}`);

    await runFullNightlyClosing(userId);
    r1 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R1" && x.topicId === topic.id);
    expect(r1).toHaveLength(1);
    expect(r1[0].status).toBe("aktif");
  }, 60_000);

  it("konu iyileşince R1 'cozuldu' olur", async () => {
    if (!dbAvailable) return skipMessage("R1 improvement");
    const topic = subjectATopics[1];
    await h.seedProgressSession(userId, {
      date: today,
      subjectId: subjectAId,
      topicId: topic.id,
      questionCount: 25,
      correct: 5,
      wrong: 20,
    });
    await runFullNightlyClosing(userId);
    expect(
      (await h.analyticsInsights(userId)).find((x) => x.ruleKey === "R1" && x.topicId === topic.id)?.status,
    ).toBe("aktif");

    await h.seedProgressSession(userId, {
      date: today,
      subjectId: subjectAId,
      topicId: topic.id,
      questionCount: 40,
      correct: 40,
      wrong: 0,
    });
    await runFullNightlyClosing(userId);

    expect(
      (await h.analyticsInsights(userId)).find((x) => x.dedupeKey === `R1:topic:${topic.id}:${isoWeek}`)?.status,
    ).toBe("cozuldu");
  }, 60_000);

  it("yeni aktivite olmadan ikinci koşu R1'i yanlışlıkla 'cozuldu' yapmaz (R9 dirty-set istisnası)", async () => {
    if (!dbAvailable) return skipMessage("R1 dirty-set exception");
    const topic = subjectATopics[2];
    await h.seedProgressSession(userId, {
      date: today,
      subjectId: subjectAId,
      topicId: topic.id,
      questionCount: 30,
      correct: 6,
      wrong: 24,
    });
    await runFullNightlyClosing(userId);
    await runFullNightlyClosing(userId);
    await runFullNightlyClosing(userId);

    expect(
      (await h.analyticsInsights(userId)).find((x) => x.dedupeKey === `R1:topic:${topic.id}:${isoWeek}`)?.status,
    ).toBe("aktif");
  }, 60_000);
});

describe("INSIGHT-RULE-RESTORE-A — R4 (tekrar birikimi) via Progress SR debt", () => {
  it("vadesi geçmiş aktif SR > 10 → 'uyari'; eşiğin altına inince 'cozuldu'", async () => {
    if (!dbAvailable) return skipMessage("R4");
    await h.seedProgressSrItems(userId, { topicId: subjectATopics[0].id, nextReviewDate: yesterday, count: 11 });

    await runFullNightlyClosing(userId);

    let r4 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R4");
    expect(r4).toHaveLength(1);
    expect(r4[0]).toMatchObject({ severity: "uyari", type: "tekrar_birikimi", status: "aktif" });
    expect(r4[0].dedupeKey).toBe(`R4:global:${isoWeek}`);

    // Drop below the fixed threshold of 10.
    h.resetProgressUser(userId);
    await h.seedProgressSrItems(userId, { topicId: subjectATopics[0].id, nextReviewDate: yesterday, count: 5 });
    await runFullNightlyClosing(userId);

    r4 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R4");
    expect(r4).toHaveLength(1);
    expect(r4[0].status).toBe("cozuldu");
  }, 60_000);
});

describe("INSIGHT-RULE-RESTORE-A — R5 (davranışsal) via Progress wrong-answer aggregate", () => {
  it("son 14 gün yanlışlarında tek neden ≥ %50 (min 8) → 'uyari'", async () => {
    if (!dbAvailable) return skipMessage("R5");
    await h.seedProgressWrongAnswers(userId, {
      subjectId: subjectAId,
      topicId: subjectATopics[0].id,
      mistakeReason: "dikkat_hatasi",
      count: 6,
    });
    await h.seedProgressWrongAnswers(userId, {
      subjectId: subjectAId,
      topicId: subjectATopics[0].id,
      mistakeReason: "bilgi_eksigi",
      count: 2,
    });

    await runFullNightlyClosing(userId);

    const r5 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R5" && x.subjectId === subjectAId);
    expect(r5).toHaveLength(1);
    expect(r5[0]).toMatchObject({ severity: "uyari", type: "davranissal", status: "aktif" });
    expect(r5[0].dedupeKey).toBe(`R5:subject:${subjectAId}:${isoWeek}`);
    expect(r5[0].body).toContain("dikkat_hatasi");
  }, 60_000);

  it("baskın neden %50'nin altındaysa R5 üretmez", async () => {
    if (!dbAvailable) return skipMessage("R5 negative");
    await h.seedProgressWrongAnswers(userId, { subjectId: subjectAId, topicId: subjectATopics[0].id, mistakeReason: "dikkat_hatasi", count: 4 });
    await h.seedProgressWrongAnswers(userId, { subjectId: subjectAId, topicId: subjectATopics[0].id, mistakeReason: "bilgi_eksigi", count: 3 });
    await h.seedProgressWrongAnswers(userId, { subjectId: subjectAId, topicId: subjectATopics[0].id, mistakeReason: "islem_hatasi", count: 3 });

    await runFullNightlyClosing(userId);

    expect((await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R5")).toHaveLength(0);
  }, 60_000);
});

describe("INSIGHT-RULE-RESTORE-A — R7 (ağırlık sapması) via Planner target + Progress actuals", () => {
  it("Temel fazda büyük sapmada bile yalnızca 'bilgi' üretir, asla 'kritik' değil", async () => {
    if (!dbAvailable) return skipMessage("R7");

    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      { date: yesterday, dayNumber: 1, phase: "temel" },
      {
        date: today,
        dayNumber: 2,
        phase: "temel",
        tasks: [{ type: "soru_cozumu", title: "Plan görevi", targetQuestions: 100, subjectKey: subjectAKey }],
      },
    ]);

    // Real study is entirely in a different subject -> subjectA share ~0 vs plan ~100.
    await h.seedProgressSession(userId, {
      date: today,
      subjectId: subjectBId,
      topicId: subjectBTopics[0].id,
      questionCount: 50,
      correct: 40,
      wrong: 10,
    });

    await runFullNightlyClosing(userId);

    const r7 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R7");
    expect(r7.length).toBeGreaterThan(0);
    for (const row of r7) expect(row.severity).not.toBe("kritik");
    const subjectARow = r7.find((x) => x.subjectId === subjectAId);
    expect(subjectARow).toMatchObject({ severity: "bilgi", type: "agirlik_sapmasi", status: "aktif" });
    expect(subjectARow!.dedupeKey).toBe(`R7:subject:${subjectAId}:${isoWeek}`);
  }, 60_000);
});

describe("regression — R2/R3 (deneme trendi) + R8 (devir tıkanması) still green", () => {
  it("R2: 3 ardışık düşen genel_deneme neti 'kritik'; ikinci koşu çift üretmez", async () => {
    if (!dbAvailable) return skipMessage("R2 regression");
    const dates = ["2026-07-01", "2026-07-02", "2026-07-03"];
    for (const [i, net] of [30, 25, 20].entries()) {
      await h.seedExam(userId, {
        date: dates[i],
        name: `Deneme ${i}`,
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [
          {
            subjectId: subjectAId,
            correct: net,
            wrong: 0,
            blank: 0,
          },
        ],
      });
    }

    await runFullNightlyClosing(userId);
    let r2 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R2" && x.subjectId === subjectAId);
    expect(r2).toHaveLength(1);
    expect(r2[0]).toMatchObject({ severity: "kritik", type: "dusus_trendi", status: "aktif" });

    await runFullNightlyClosing(userId);
    r2 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R2" && x.subjectId === subjectAId);
    expect(r2).toHaveLength(1);
  }, 60_000);

  it("R8: carry_count>=2 'bekliyor' görev için 'aktif'; görev tamamlanınca 'cozuldu'", async () => {
    if (!dbAvailable) return skipMessage("R8 regression");
    const taskId = "dddd0000-0000-4000-8000-0000000d8001";
    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      { date: yesterday, dayNumber: 1, tasks: [{ id: taskId, type: "tekrar", title: "Tıkanmış görev", status: "bekliyor", carryCount: 2 }] },
      { date: today, dayNumber: 2 },
    ]);

    await runFullNightlyClosing(userId);
    let rows = (await h.analyticsInsights(userId)).filter((x) => x.dedupeKey === `R8:task:${taskId}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ruleKey: "R8", severity: "uyari", status: "aktif" });

    await fetch(`${h.plannerBaseUrl}/v1/planner/tasks/${taskId}/status`, {
      method: "POST",
      headers: { Authorization: `Bearer ${h.token(userId)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "tamamlandi" }),
    });
    await runFullNightlyClosing(userId);
    rows = (await h.analyticsInsights(userId)).filter((x) => x.dedupeKey === `R8:task:${taskId}`);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("cozuldu");
  }, 60_000);
});

describe("telafi yolu (closeYesterdayIfNeeded) hiç içgörü persist etmez", () => {
  it("R4 koşulu hazır olsa bile telafi yolu içgörü üretmez", async () => {
    if (!dbAvailable) return skipMessage("telafi");
    await h.seedProgressSrItems(userId, { topicId: subjectATopics[0].id, nextReviewDate: yesterday, count: 12 });

    await closeYesterdayIfNeeded(userId);

    expect(await h.analyticsInsights(userId)).toHaveLength(0);
  }, 60_000);
});
