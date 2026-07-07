import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  examSubjectResults,
  exams,
  insights,
  programDays,
  srItems,
  studySessions,
  subjects,
  tasks,
  topics,
  wrongAnswers,
} from "@/db/schema";
import { closeYesterdayIfNeeded, runFullNightlyClosing } from "../cron";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * S4-A (Insight Engine): cron adım 5'in R1,R2,R3,R4,R5,R7,R8'i doğru
 * hesapladığını, `dedupe_key` ile aynı hafta içinde çift üretmediğini ve
 * koşul kalkınca `cozuldu` yaptığını doğrular (Bölüm 22, Implementation
 * Plan S4 Bölüm 26.1). R6 kullanıcı onayıyla kapsam dışı bırakıldığı için
 * burada test edilmez (bkz. `domain/insight-rules.ts` dosya başı notu).
 */
const userId = randomUUID();
let dbAvailable = false;
let today: string;
let yesterday: string;
let subjectAId: string;
let subjectBId: string;
let todayDayId: string;

beforeEach(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;

  const [{ todayStr }] = await db.execute<{ todayStr: string }>(
    sql`select app_today()::text as "todayStr"`,
  );
  today = todayStr;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  yesterday = d.toISOString().slice(0, 10);

  const [subjectA] = await db
    .insert(subjects)
    .values({
      userId,
      name: `Test Ders A ${randomUUID()}`,
      category: "gy",
      examQuestionCount: 30,
      color: "blue",
      sortOrder: 1,
    })
    .returning({ id: subjects.id });
  subjectAId = subjectA.id;

  const [subjectB] = await db
    .insert(subjects)
    .values({
      userId,
      name: `Test Ders B ${randomUUID()}`,
      category: "gk",
      examQuestionCount: 20,
      color: "amber",
      sortOrder: 2,
    })
    .returning({ id: subjects.id });
  subjectBId = subjectB.id;

  await db.insert(programDays).values({ userId, date: yesterday, dayNumber: 1, phase: "temel" });
  const [tDay] = await db
    .insert(programDays)
    .values({ userId, date: today, dayNumber: 2, phase: "temel" })
    .returning({ id: programDays.id });
  todayDayId = tDay.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(insights).where(eq(insights.userId, userId));
  await db.delete(examSubjectResults).where(eq(examSubjectResults.userId, userId));
  await db.delete(exams).where(eq(exams.userId, userId));
  // sr_items.wrong_answer_id → wrong_answers FK'si cascade değildir (Bölüm 10.8);
  // wrong_answers silinmeden önce bağlı sr_items silinmelidir (bkz. wrong-answers.ts deleteWrongAnswerCore).
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, userId));
  await db.delete(studySessions).where(eq(studySessions.userId, userId));
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(topics).where(eq(topics.userId, userId));
  await db.delete(subjects).where(eq(subjects.userId, userId));
});

describe("runFullNightlyClosing — içgörü R1 (zayıf konu)", () => {
  it("min 20 soru + doğruluk < %60 ise 'aktif' üretir; ikinci koşuda aynı hafta içinde çift üretmez", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R1");
      return;
    }

    const [topic] = await db
      .insert(topics)
      .values({ userId, subjectId: subjectAId, name: `R1 Konu ${randomUUID()}`, sortOrder: 1 })
      .returning({ id: topics.id });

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
    // İki tam `runFullNightlyClosing` koşusu — global eşiğin üzerinde ekstra pay bırakılır.
  }, 45_000);
});

describe("runFullNightlyClosing — içgörü R2/R3 (deneme trendi)", () => {
  it("son 3 genel_deneme neti ardışık düşüşte 'kritik' R2 üretir", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R2");
      return;
    }

    const nets: [number, number, number] = [30, 25, 20];
    for (const [i, netTarget] of nets.entries()) {
      const [exam] = await db
        .insert(exams)
        .values({
          userId,
          date: today,
          name: `Deneme ${i}`,
          type: "genel_deneme",
          totalQuestions: 120,
        })
        .returning({ id: exams.id });
      // correct - wrong/4 = netTarget → wrong=0, correct=netTarget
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
  });
});

describe("runFullNightlyClosing — içgörü R4 (tekrar birikimi)", () => {
  it("vadesi geçmiş aktif SR > 10 ise global 'uyari' üretir; eşiğin altına inince 'cozuldu' olur", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R4");
      return;
    }
    // 11 konu + iki tam `runFullNightlyClosing` koşusu (her koşuda adım 3/5
    // konu başına gerçek ağ round-trip'i yapar) — gerçek Supabase üzerinde
    // varsayılan 15 sn testTimeout'unu aşabilir.

    const topicIds: string[] = [];
    for (let i = 0; i < 11; i++) {
      const [topic] = await db
        .insert(topics)
        .values({ userId, subjectId: subjectAId, name: `R4 Konu ${i} ${randomUUID()}`, sortOrder: i + 1 })
        .returning({ id: topics.id });
      topicIds.push(topic.id);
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

    let rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R4")));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ severity: "uyari", status: "aktif" });
    const dedupeKey = rows[0].dedupeKey;

    // Eşiğin altına in (11 → 9 aktif madde bırak).
    await db
      .delete(srItems)
      .where(and(eq(srItems.userId, userId), inArray(srItems.topicId, topicIds.slice(0, 3))));

    await runFullNightlyClosing(userId);

    rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.dedupeKey, dedupeKey)));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("cozuldu");
  }, 45_000);
});

describe("runFullNightlyClosing — içgörü R5 (davranışsal)", () => {
  it("son 14 günde tek hata nedeni ≥ %50 (min 8) ise 'uyari' üretir", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R5");
      return;
    }

    const [topic] = await db
      .insert(topics)
      .values({ userId, subjectId: subjectAId, name: `R5 Konu ${randomUUID()}`, sortOrder: 1 })
      .returning({ id: topics.id });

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
  });
});

describe("runFullNightlyClosing — içgörü R7 (ağırlık sapması, faz-farkında)", () => {
  it("Temel fazda büyük sapmada bile yalnızca 'bilgi' üretir, asla 'kritik' üretmez", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R7");
      return;
    }

    // Kümülatif plan: yalnızca subjectA için soru_cozumu hedefi var (bugüne kadar).
    await db.insert(tasks).values({
      userId,
      programDayId: todayDayId,
      subjectId: subjectAId,
      type: "soru_cozumu",
      title: "Plan görevi",
      targetQuestions: 100,
      status: "bekliyor",
      sortOrder: 1,
    });

    // Gerçek çalışma tamamen subjectB'de — subjectA payı %0, subjectB payı %100.
    await db.insert(studySessions).values({
      userId,
      subjectId: subjectBId,
      questionCount: 50,
      correct: 40,
      wrong: 10,
      blank: 0,
    });

    await runFullNightlyClosing(userId);

    const allR7 = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R7")));
    expect(allR7.length).toBeGreaterThan(0);
    for (const row of allR7) {
      expect(row.severity).not.toBe("kritik");
    }
    const subjectARow = allR7.find((r) => r.subjectId === subjectAId);
    expect(subjectARow?.severity).toBe("bilgi");
  });
});

describe("runFullNightlyClosing — içgörü R8 (devir tıkanması)", () => {
  it("carry_count>=2 iken 'bekliyor' kalan görev için üretir; görev tamamlanınca 'cozuldu' olur", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R8");
      return;
    }

    const [task] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: todayDayId,
        type: "tekrar",
        title: "Tıkanmış görev",
        status: "bekliyor",
        carryCount: 2,
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    await runFullNightlyClosing(userId);

    let rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.ruleKey, "R8"), eq(insights.dedupeKey, `R8:task:${task.id}`)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ severity: "uyari", status: "aktif" });

    await db.update(tasks).set({ status: "tamamlandi" }).where(eq(tasks.id, task.id));
    await runFullNightlyClosing(userId);

    rows = await db
      .select()
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.dedupeKey, `R8:task:${task.id}`)));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("cozuldu");
    // İki tam `runFullNightlyClosing` koşusu — global eşiğin üzerinde ekstra pay bırakılır.
  }, 45_000);
});

describe("closeYesterdayIfNeeded — telafi içgörü adımını çalıştırmaz (regresyon)", () => {
  it("R4 koşulları hazır olsa bile telafi yolu hiç içgörü üretmez", async () => {
    if (!dbAvailable) {
      skipMessage("telafi — içgörü atlanır");
      return;
    }

    for (let i = 0; i < 11; i++) {
      const [topic] = await db
        .insert(topics)
        .values({ userId, subjectId: subjectAId, name: `Telafi Konu ${i} ${randomUUID()}`, sortOrder: i + 1 })
        .returning({ id: topics.id });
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
  });
});
