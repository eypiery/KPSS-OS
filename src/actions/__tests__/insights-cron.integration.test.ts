import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { examSubjectResults, exams, srItems, studySessions, subjects } from "@/db/schema";
import { closeYesterdayIfNeeded, runFullNightlyClosing } from "@/application/cron";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  pickTopicFixtures,
  skipMessage,
  tryConnect,
  type TopicFixture,
} from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * S4-A (Insight Engine) — cron adım 5'in tetiklenen sinyalleri persist ettiğini
 * doğrular.
 *
 * INSIGHTS-CUTOVER-A — içgörü kalıcılığı Core `insights` tablosundan çıkıp
 * Standalone Analytics servisine (kendi Analytics PostgreSQL'i) taşındı: cron
 * hâlâ Core `exams` / `program_days` girdilerini okur, kuralları çalıştırır ve
 * `analyticsServiceClient.systemReconcileInsights` ile TEK transaction'da
 * uzlaştırır (yeni sinyal → ekle, koşul kalkınca → `cozuldu`). Assertion'lar bu
 * yüzden harness'in Analytics DB'sini okur; Core `insights` yazımı YOKtur.
 *
 * NOT (pre-existing, kapsam dışı): `6df9fa0` (Progress residual cutover) R1
 * (zayıf konu — `stepMastery` artık `signals: []` döndürüyor), R4 (tekrar
 * birikimi — SR borcu Progress servisinden), R5 ve R7 sinyal üretimini cron'dan
 * ayırdı. Progress/Planner FROZEN olduğundan bu kuralların cron'a yeniden
 * bağlanması bu fazın kapsamı dışıdır; buradaki eski R1/R4/R5/R7 blokları
 * kaldırılmıştır. Persist seam'i R2 + R8 üzerinden kanıtlanır.
 */
let h: CronHarness;
let userId: string;
let dbAvailable = false;
let today: string;
let yesterday: string;
let subjectAId: string;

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

  const allTopics = await pickTopicFixtures(104);
  const bySubject = new Map<string, TopicFixture[]>();
  for (const t of allTopics) {
    const list = bySubject.get(t.subjectId) ?? [];
    list.push(t);
    bySubject.set(t.subjectId, list);
  }
  const [biggestSubjectId] = [...bySubject.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  subjectAId = biggestSubjectId;
  await db.select({ name: subjects.name }).from(subjects).where(eq(subjects.id, subjectAId));

  await h.clearPlannerUser(userId);
  await h.seedPlannerProgram(userId, [
    { date: yesterday, dayNumber: 1, phase: "temel" },
    { date: today, dayNumber: 2, phase: "temel" },
  ]);
});

afterEach(async () => {
  if (!dbAvailable) return;
  await h.clearAnalyticsUser(userId);
  await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, userId));
  await db.delete(exams).where(eq(exams.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(studySessions).where(eq(studySessions.userId, userId));
  await h.clearPlannerUser(userId);
});

describe("runFullNightlyClosing — cron içgörü persist seam (Analytics DB)", () => {
  it("R2: 3 ardışık düşen genel_deneme neti 'kritik' üretir; ikinci koşu çift üretmez", async () => {
    if (!dbAvailable) return skipMessage("cron içgörü R2");

    for (const [i, net] of [30, 25, 20].entries()) {
      const [exam] = await db
        .insert(exams)
        .values({ userId, date: today, name: `Deneme ${i}`, type: "genel_deneme", totalQuestions: 120 })
        .returning({ id: exams.id });
      await db.insert(examSubjectResults).values({
        userId,
        examId: exam.id,
        subjectId: subjectAId,
        correct: net,
        wrong: 0,
        blank: 0,
      });
    }

    await runFullNightlyClosing(userId);

    let r2 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R2" && x.subjectId === subjectAId);
    expect(r2).toHaveLength(1);
    expect(r2[0]).toMatchObject({ severity: "kritik", type: "dusus_trendi", status: "aktif" });

    // Second run: same condition still fires — dedupe_key keeps it single.
    await runFullNightlyClosing(userId);
    r2 = (await h.analyticsInsights(userId)).filter((x) => x.ruleKey === "R2" && x.subjectId === subjectAId);
    expect(r2).toHaveLength(1);
    expect(r2[0].status).toBe("aktif");
  }, 60_000);

  it("R8: carry_count>=2 'bekliyor' görev için 'aktif' üretir; görev tamamlanınca 'cozuldu'", async () => {
    if (!dbAvailable) return skipMessage("cron içgörü R8");

    const taskId = "dddd0000-0000-4000-8000-0000000d8001";
    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      {
        date: yesterday,
        dayNumber: 1,
        tasks: [{ id: taskId, type: "tekrar", title: "Tıkanmış görev", status: "bekliyor", carryCount: 2 }],
      },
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

  it("closeYesterdayIfNeeded (telafi yolu) hiç içgörü persist etmez", async () => {
    if (!dbAvailable) return skipMessage("cron telafi — içgörü atlanır");

    for (const [i, net] of [30, 25, 20].entries()) {
      const [exam] = await db
        .insert(exams)
        .values({ userId, date: today, name: `Deneme ${i}`, type: "genel_deneme", totalQuestions: 120 })
        .returning({ id: exams.id });
      await db.insert(examSubjectResults).values({
        userId,
        examId: exam.id,
        subjectId: subjectAId,
        correct: net,
        wrong: 0,
        blank: 0,
      });
    }

    await closeYesterdayIfNeeded(userId);

    expect(await h.analyticsInsights(userId)).toHaveLength(0);
  }, 60_000);
});
