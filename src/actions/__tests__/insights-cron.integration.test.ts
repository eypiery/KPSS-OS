import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resolveSubjectKey } from "@kpss/curriculum";
import { db } from "@/db/client";
import {
  dailyMetrics,
  examSubjectResults,
  exams,
  insights,
  srItems,
  studySessions,
  subjects,
  userTopicProgress,
  wrongAnswers,
} from "@/db/schema";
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
 * S4-A (Insight Engine): cron adım 5'in R1-R5, R7, R8'i doğru hesapladığını,
 * `dedupe_key` ile aynı hafta içinde çift üretmediğini ve koşul kalkınca
 * `cozuldu` yaptığını doğrular.
 *
 * PLANNER-CUTOVER-CLOSE-A — R7 (ağırlık sapması: plan hedefi Planner
 * range-summary'sinden) ve R8 (devir tıkanması: Planner carry-blocked
 * listesinden) artık Planner servisini okur; plan tarafı harness ile Planner'a
 * kurulur, gerçek çalışma tarafı Core `study_sessions`'da kalır.
 */
let h: CronHarness;
let userId: string;
let dbAvailable = false;
let today: string;
let yesterday: string;
let subjectAId: string;
let subjectBId: string;
let subjectAKey: string;
let subjectATopics: TopicFixture[];

async function seedProgram() {
  await h.clearPlannerUser(userId);
  await h.seedPlannerProgram(userId, [
    { date: yesterday, dayNumber: 1, phase: "temel" },
    { date: today, dayNumber: 2, phase: "temel" },
  ]);
}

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
  const [biggestSubjectId, biggestTopics] = [...bySubject.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  subjectAId = biggestSubjectId;
  subjectATopics = biggestTopics;
  subjectBId = [...bySubject.keys()].find((id) => id !== subjectAId)!;

  const [{ name }] = await db.select({ name: subjects.name }).from(subjects).where(eq(subjects.id, subjectAId));
  subjectAKey = resolveSubjectKey(name)!;

  await seedProgram();
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(insights).where(eq(insights.userId, userId));
  await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, userId));
  await db.delete(exams).where(eq(exams.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(studySessions).where(eq(studySessions.userId, userId));
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
  await h.clearPlannerUser(userId);
});

describe("runFullNightlyClosing — içgörü R1 (zayıf konu)", () => {
  it("min 20 soru + doğruluk < %60 ise 'aktif' üretir; ikinci koşuda çift üretmez", async () => {
    if (!dbAvailable) return skipMessage("içgörü R1");

    const topic = subjectATopics[0];
    await db.insert(studySessions).values({
      userId,
      subjectId: subjectAId,
      topicId: topic.id,
      questionCount: 25,
      correct: 10,
      wrong: 15,
      blank: 0,
    });

    await runFullNightlyClosing(userId);

    let rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R1"), eq(insights.topicId, topic.id)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ severity: "uyari", status: "aktif", type: "zayif_konu" });

    await runFullNightlyClosing(userId);
    rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R1"), eq(insights.topicId, topic.id)));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("aktif");
  }, 45_000);

  it("P1-G — yeni aktivite olmadan ikinci koşu R1'i yanlışlıkla 'cozuldu' yapmaz", async () => {
    if (!dbAvailable) return skipMessage("içgörü R1 — dirty-set reconcile istisnası");

    const topic = subjectATopics[1];
    await db.insert(studySessions).values({
      userId,
      subjectId: subjectAId,
      topicId: topic.id,
      questionCount: 25,
      correct: 5,
      wrong: 20,
      blank: 0,
    });

    await runFullNightlyClosing(userId);
    const [afterFirst] = await db
      .select({ status: insights.status, dedupeKey: insights.dedupeKey })
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R1"), eq(insights.topicId, topic.id)));
    expect(afterFirst.status).toBe("aktif");

    await runFullNightlyClosing(userId);
    await runFullNightlyClosing(userId);

    const [afterMore] = await db
      .select({ status: insights.status })
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.dedupeKey, afterFirst.dedupeKey)));
    expect(afterMore.status).toBe("aktif");
  }, 45_000);

  it("konu gerçekten iyileşirse R1 'cozuldu' olur", async () => {
    if (!dbAvailable) return skipMessage("içgörü R1 — gerçek iyileşme");

    const topic = subjectATopics[2];
    await db.insert(studySessions).values({
      userId,
      subjectId: subjectAId,
      topicId: topic.id,
      questionCount: 25,
      correct: 5,
      wrong: 20,
      blank: 0,
    });
    await runFullNightlyClosing(userId);
    const [afterFirst] = await db
      .select({ status: insights.status, dedupeKey: insights.dedupeKey })
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R1"), eq(insights.topicId, topic.id)));
    expect(afterFirst.status).toBe("aktif");

    await db.insert(studySessions).values({
      userId,
      subjectId: subjectAId,
      topicId: topic.id,
      questionCount: 25,
      correct: 25,
      wrong: 0,
      blank: 0,
    });
    await runFullNightlyClosing(userId);

    const [afterImprove] = await db
      .select({ status: insights.status })
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.dedupeKey, afterFirst.dedupeKey)));
    expect(afterImprove.status).toBe("cozuldu");
  }, 45_000);
});

describe("runFullNightlyClosing — içgörü R2/R3 (deneme trendi)", () => {
  it("son 3 genel_deneme neti ardışık düşüşte 'kritik' R2 üretir", async () => {
    if (!dbAvailable) return skipMessage("içgörü R2");

    const nets: [number, number, number] = [30, 25, 20];
    for (const [i, netTarget] of nets.entries()) {
      const [exam] = await db
        .insert(exams)
        .values({ userId, date: today, name: `Deneme ${i}`, type: "genel_deneme", totalQuestions: 120 })
        .returning({ id: exams.id });
      await db.insert(examSubjectResults).values({
        userId,
        examId: exam.id,
        subjectId: subjectAId,
        correct: netTarget,
        wrong: 0,
        blank: 0,
      });
    }

    await runFullNightlyClosing(userId);

    const rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R2"), eq(insights.subjectId, subjectAId)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ severity: "kritik", type: "dusus_trendi", status: "aktif" });
  }, 45_000);
});

describe("runFullNightlyClosing — içgörü R4 (tekrar birikimi)", () => {
  it("vadesi geçmiş aktif SR > 10 ise 'uyari' üretir; eşiğin altına inince 'cozuldu'", async () => {
    if (!dbAvailable) return skipMessage("içgörü R4");

    const topicIds = subjectATopics.slice(0, 11).map((t) => t.id);
    for (const topicId of topicIds) {
      await db.insert(srItems).values({
        userId,
        refType: "konu",
        topicId,
        currentStep: 1,
        nextReviewDate: yesterday,
        status: "aktif",
      });
    }

    await runFullNightlyClosing(userId);

    let rows = await db.select().from(insights).where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R4")));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ severity: "uyari", status: "aktif" });
    const dedupeKey = rows[0].dedupeKey;

    await db.delete(srItems).where(and(eq(srItems.userId, userId), inArray(srItems.topicId, topicIds.slice(0, 3))));

    await runFullNightlyClosing(userId);

    rows = await db.select().from(insights).where(and(eq(insights.userId, userId), eq(insights.dedupeKey, dedupeKey)));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("cozuldu");
  }, 45_000);
});

describe("runFullNightlyClosing — içgörü R5 (davranışsal)", () => {
  it("son 14 günde tek hata nedeni ≥ %50 (min 8) ise 'uyari' üretir", async () => {
    if (!dbAvailable) return skipMessage("içgörü R5");

    const topic = subjectATopics[0];
    for (let i = 0; i < 6; i++) {
      await db.insert(wrongAnswers).values({
        userId,
        subjectId: subjectAId,
        topicId: topic.id,
        difficulty: "orta",
        mistakeReason: "dikkat_hatasi",
        correctReasoning: "Test",
      });
    }
    for (let i = 0; i < 2; i++) {
      await db.insert(wrongAnswers).values({
        userId,
        subjectId: subjectAId,
        topicId: topic.id,
        difficulty: "orta",
        mistakeReason: "bilgi_eksigi",
        correctReasoning: "Test",
      });
    }

    await runFullNightlyClosing(userId);

    const rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R5"), eq(insights.subjectId, subjectAId)));
    expect(rows).toHaveLength(1);
    expect(rows[0].severity).toBe("uyari");
    expect(rows[0].body).toContain("dikkat_hatasi");
  }, 45_000);
});

describe("runFullNightlyClosing — içgörü R7 (ağırlık sapması; plan Planner'dan)", () => {
  it("Temel fazda büyük sapmada bile yalnızca 'bilgi' üretir, asla 'kritik' değil", async () => {
    if (!dbAvailable) return skipMessage("içgörü R7");

    // Plan hedefi: yalnızca subjectA'da soru_cozumu — Planner programına kurulur.
    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      { date: yesterday, dayNumber: 1, phase: "temel" },
      {
        date: today,
        dayNumber: 2,
        phase: "temel",
        tasks: [
          {
            type: "soru_cozumu",
            title: "Plan görevi",
            targetQuestions: 100,
            subjectKey: subjectAKey,
          },
        ],
      },
    ]);

    // Gerçek çalışma tamamen subjectB'de — Core study_sessions.
    await db.insert(studySessions).values({
      userId,
      subjectId: subjectBId,
      questionCount: 50,
      correct: 40,
      wrong: 10,
      blank: 0,
    });

    await runFullNightlyClosing(userId);

    const allR7 = await db.select().from(insights).where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R7")));
    expect(allR7.length).toBeGreaterThan(0);
    for (const row of allR7) expect(row.severity).not.toBe("kritik");
    const subjectARow = allR7.find((r) => r.subjectId === subjectAId);
    expect(subjectARow?.severity).toBe("bilgi");
  }, 45_000);
});

describe("runFullNightlyClosing — içgörü R8 (devir tıkanması; Planner carry-blocked)", () => {
  it("carry_count>=2 iken 'bekliyor' kalan görev için üretir; tamamlanınca 'cozuldu'", async () => {
    if (!dbAvailable) return skipMessage("içgörü R8");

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

    let rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R8"), eq(insights.dedupeKey, `R8:task:${taskId}`)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ severity: "uyari", status: "aktif" });

    await fetch(`${h.plannerBaseUrl}/v1/planner/tasks/${taskId}/status`, {
      method: "POST",
      headers: { Authorization: `Bearer ${h.token(userId)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "tamamlandi" }),
    });
    await runFullNightlyClosing(userId);

    rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.dedupeKey, `R8:task:${taskId}`)));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("cozuldu");
  }, 45_000);
});

describe("closeYesterdayIfNeeded — telafi içgörü adımını çalıştırmaz", () => {
  it("R4 koşulları hazır olsa bile telafi yolu hiç içgörü üretmez", async () => {
    if (!dbAvailable) return skipMessage("telafi — içgörü atlanır");

    for (const topic of subjectATopics.slice(0, 11)) {
      await db.insert(srItems).values({
        userId,
        refType: "konu",
        topicId: topic.id,
        currentStep: 1,
        nextReviewDate: yesterday,
        status: "aktif",
      });
    }

    await closeYesterdayIfNeeded(userId);

    const rows = await db.select().from(insights).where(eq(insights.userId, userId));
    expect(rows).toHaveLength(0);
  }, 45_000);
});
