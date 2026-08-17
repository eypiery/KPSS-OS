import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  dailyMetrics,
  examSubjectResults,
  exams,
  insights,
  programDays,
  srItems,
  studySessions,
  tasks,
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

/**
 * S4-A (Insight Engine): cron adım 5'in R1,R2,R3,R4,R5,R7,R8'i doğru
 * hesapladığını, `dedupe_key` ile aynı hafta içinde çift üretmediğini ve
 * koşul kalkınca `cozuldu` yaptığını doğrular (Bölüm 22, Implementation
 * Plan S4 Bölüm 26.1). R6 kullanıcı onayıyla kapsam dışı bırakıldığı için
 * burada test edilmez (bkz. `domain/insight-rules.ts` dosya başı notu).
 */
let userId: string;
let dbAvailable = false;
let today: string;
let yesterday: string;
let subjectAId: string;
let subjectBId: string;
let todayDayId: string;
/** subjectAId'a ait, en az 12 elemanlı gerçek konu havuzu (R1/R4/R5/telafi testleri için). */
let subjectATopics: TopicFixture[];

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
});

beforeEach(async () => {
  if (!dbAvailable) return;

  const [{ todayStr }] = await db.execute<{ todayStr: string }>(
    sql`select app_today()::text as "todayStr"`,
  );
  today = todayStr;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  yesterday = d.toISOString().slice(0, 10);

  // P1-B: subjects/topics global katalog — 12+ konusu olan bir dersi
  // (subjectA) ve ondan farklı ikinci bir dersi (subjectB) gerçek
  // kataloğun tamamından (104 konu) türet.
  const allTopics = await pickTopicFixtures(104);
  const bySubject = new Map<string, TopicFixture[]>();
  for (const t of allTopics) {
    const list = bySubject.get(t.subjectId) ?? [];
    list.push(t);
    bySubject.set(t.subjectId, list);
  }
  const [biggestSubjectId, biggestTopics] = [...bySubject.entries()].sort(
    (a, b) => b[1].length - a[1].length,
  )[0];
  subjectAId = biggestSubjectId;
  subjectATopics = biggestTopics;
  subjectBId = [...bySubject.keys()].find((id) => id !== subjectAId)!;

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
  // P1-G Exit Gate #1 hijyen düzeltmesi — `dailyMetrics` daha önce burada
  // TEMİZLENMİYORDU: bu dosyanın testleri `runFullNightlyClosing` (→
  // stepSnapshot) çağırdığından her koşu bir `daily_metrics` satırı
  // bırakıyordu; canlı DB'de bulunan 21 orphan `daily_metrics` satırının
  // kanıtlanan kök nedeniydi.
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
});

describe("runFullNightlyClosing — içgörü R1 (zayıf konu)", () => {
  it("min 20 soru + doğruluk < %60 ise 'aktif' üretir; ikinci koşuda aynı hafta içinde çift üretmez", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R1");
      return;
    }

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
    // P1-G (R9): ikinci koşuda konuda YENİ aktivite yok → dirty değil →
    // stepMastery bu konuyu hiç değerlendirmedi. Reconcile bu durumda
    // "tetiklenmedi" ≠ "artık geçerli değil" ayrımını yapmalı — hâlâ
    // 'aktif' kalmalı (yanlışlıkla 'cozuldu' YAPILMAMALI, bkz. cron.ts
    // stepInsights'ın R1 reconcile istisnası).
    expect(rows[0].status).toBe("aktif");
    // İki tam `runFullNightlyClosing` koşusu — global eşiğin üzerinde ekstra pay bırakılır.
  }, 45_000);

  it("P1-G — konuda yeni aktivite OLMADAN ikinci koşu R1'i yanlışlıkla 'cozuldu' yapmaz (dirty-set reconcile istisnası)", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R1 — dirty-set reconcile istisnası");
      return;
    }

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

    // Konuda HİÇBİR yeni girdi yok (aynı çalışma kalıyor) — üç kez daha
    // koş; R1 her seferinde dirty-set dışında kalmalı ama 'aktif' kalmaya
    // devam etmeli (naif reconcile bunu ilk ekstra koşuda 'cozuldu' yapardı).
    await runFullNightlyClosing(userId);
    await runFullNightlyClosing(userId);

    const [afterMore] = await db
      .select({ status: insights.status })
      .from(insights)
      .where(and(eq(insights.userId, userId), eq(insights.dedupeKey, afterFirst.dedupeKey)));
    expect(afterMore.status).toBe("aktif");
  }, 45_000);

  it("konu gerçekten iyileşirse (yeni aktivite, doğruluk eşiğin üstüne çıkar) R1 'cozuldu' olur", async () => {
    if (!dbAvailable) {
      skipMessage("içgörü R1 — gerçek iyileşme");
      return;
    }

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

    // YENİ aktivite — last-50 birikimi artık %60 eşiğinin üstüne çıkacak
    // kadar güçlü (konu tekrar dirty → gerçekten yeniden değerlendirilir).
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
  });
});
