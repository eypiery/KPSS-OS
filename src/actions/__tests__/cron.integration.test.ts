import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  dailyMetrics,
  programDays,
  settings,
  srItems,
  studySessions,
  tasks,
  userTopicProgress,
} from "@/db/schema";
import { closeYesterdayIfNeeded, runFullNightlyClosing } from "@/application/cron";
import { pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Implementation Plan S2 (S2-C Entegrasyon, RT2-06): nightly cron adımları
 * gerçek `service-role db` üzerinden (RT2-07) doğru `user_id` ile çalışır;
 * her adım idempotenttir (iki kez çalıştırıldığında tek sonuç verir);
 * telafi yalnızca hafif adımları (devir, snapshot, mühür) çalıştırır.
 *
 * `runFullNightlyClosing`/`closeYesterdayIfNeeded` dahili olarak gerçek
 * `app_today()`'i kullandığından, disposable `program_days` gerçek
 * bugün/dün tarihlerinde kurulur (farklı `user_id` zaten izolasyon sağlar).
 */
const userId = randomUUID();
const otherUserId = randomUUID();
let dbAvailable = false;
let today: string;
let yesterday: string;
let yesterdayDayId: string;
let todayDayId: string;
let otherYesterdayDayId: string;
let otherTodayDayId: string;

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

  const [yDay] = await db
    .insert(programDays)
    .values({ userId, date: yesterday, dayNumber: 1, phase: "temel" })
    .returning({ id: programDays.id });
  yesterdayDayId = yDay.id;

  const [tDay] = await db
    .insert(programDays)
    .values({ userId, date: today, dayNumber: 2, phase: "temel" })
    .returning({ id: programDays.id });
  todayDayId = tDay.id;

  const [otherYDay] = await db
    .insert(programDays)
    .values({ userId: otherUserId, date: yesterday, dayNumber: 1, phase: "temel" })
    .returning({ id: programDays.id });
  otherYesterdayDayId = otherYDay.id;

  const [otherTDay] = await db
    .insert(programDays)
    .values({ userId: otherUserId, date: today, dayNumber: 2, phase: "temel" })
    .returning({ id: programDays.id });
  otherTodayDayId = otherTDay.id;
});

afterEach(async () => {
  if (!dbAvailable) return;
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userId));
  await db.delete(studySessions).where(eq(studySessions.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
  await db.delete(settings).where(eq(settings.userId, userId));
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, otherUserId));
  await db.delete(studySessions).where(eq(studySessions.userId, otherUserId));
  await db.delete(srItems).where(eq(srItems.userId, otherUserId));
  await db.delete(tasks).where(eq(tasks.userId, otherUserId));
  await db.delete(programDays).where(eq(programDays.userId, otherUserId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, otherUserId));
  await db.delete(settings).where(eq(settings.userId, otherUserId));
});

describe("runFullNightlyClosing — devir (adım 1)", () => {
  it("bekleyen görevi bugüne taşır (devredildi + carry_count+1) ve iki koşuda da tekil kalır", async () => {
    if (!dbAvailable) {
      skipMessage("cron devir — carry");
      return;
    }

    const [task] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: yesterdayDayId,
        type: "tekrar",
        title: "Dünden kalan tekrar",
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    await runFullNightlyClosing(userId);

    const [original] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, task.id));
    expect(original.status).toBe("devredildi");

    let copies = await db
      .select({ id: tasks.id, carryCount: tasks.carryCount, status: tasks.status, programDayId: tasks.programDayId })
      .from(tasks)
      .where(eq(tasks.carriedFromTaskId, task.id));
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ carryCount: 1, status: "bekliyor", programDayId: todayDayId });

    // İki kez çalıştırma — çift kopya üretmemeli (RT2-06).
    await runFullNightlyClosing(userId);
    copies = await db
      .select({ id: tasks.id, carryCount: tasks.carryCount, status: tasks.status, programDayId: tasks.programDayId })
      .from(tasks)
      .where(eq(tasks.carriedFromTaskId, task.id));
    expect(copies).toHaveLength(1);
    // İki tam `runFullNightlyClosing` koşusu; S4-A'dan beri adım 5 (içgörü)
    // de her koşuya ek round-trip'ler ekliyor — global testTimeout'un
    // üzerinde ekstra pay bırakılır.
  }, 45_000);

  it("carry_count=2 olan görevi taşımaz (carry_blocked), bekliyor kalır", async () => {
    if (!dbAvailable) {
      skipMessage("cron devir — carry_blocked");
      return;
    }

    const [task] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: yesterdayDayId,
        type: "tekrar",
        title: "Tıkanmış görev",
        status: "bekliyor",
        carryCount: 2,
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    await runFullNightlyClosing(userId);

    const [original] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, task.id));
    expect(original.status).toBe("bekliyor");

    const copies = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.carriedFromTaskId, task.id));
    expect(copies).toHaveLength(0);
  });
});

describe("runFullNightlyClosing — snapshot + mühür (adım 2/6)", () => {
  it("dünün daily_metrics snapshot'ını oluşturur ve program_days.closed_at'ı mühürler", async () => {
    if (!dbAvailable) {
      skipMessage("cron snapshot + mühür");
      return;
    }

    await runFullNightlyClosing(userId);

    const [snapshot] = await db
      .select()
      .from(dailyMetrics)
      .where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, yesterday)));
    expect(snapshot).toBeDefined();

    const [day] = await db.select({ closedAt: programDays.closedAt }).from(programDays).where(eq(programDays.id, yesterdayDayId));
    expect(day.closedAt).not.toBeNull();

    // İkinci koşu hata üretmemeli (idempotent mühür + upsert).
    await runFullNightlyClosing(userId);
    const [dayAgain] = await db.select({ closedAt: programDays.closedAt }).from(programDays).where(eq(programDays.id, yesterdayDayId));
    expect(dayAgain.closedAt).not.toBeNull();
  }, 45_000);
});

describe("runFullNightlyClosing — hakimiyet (adım 3)", () => {
  it("son-50-soru doğruluğunu (tam-satır birikimi) ve SR seviyesini mastery.ts ile hesaplayıp konuya yazar", async () => {
    if (!dbAvailable) {
      skipMessage("cron hakimiyet");
      return;
    }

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

    // P1-B: hakimiyet artık kullanıcının kendi user_topic_progress
    // satırında yaşıyor — global topics'te değil.
    const [updated] = await db
      .select({ masteryScore: userTopicProgress.masteryScore, masteryComponents: userTopicProgress.masteryComponents })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));

    // examNormPerf=null → ws=0.625/wr=0.375; srLevelScore=0 (aktif SR maddesi yok).
    // 0.625*80 + 0.375*0 = 50.
    expect(updated.masteryScore).toBe(50);
    expect(updated.masteryComponents).toMatchObject({ accuracy: 80, srLevel: 0, exam: null });
  });
});

describe("runFullNightlyClosing / closeYesterdayIfNeeded — SR borcu + buffer bloğu (adım 4)", () => {
  it("eşik aşılınca en yakın buffer güne bir kez 'Tekrar Temizleme Bloğu' atar (idempotent)", async () => {
    if (!dbAvailable) {
      skipMessage("cron SR borcu + buffer bloğu");
      return;
    }

    await db.insert(settings).values({
      userId,
      targetNetTotal: "90.00",
      targetNets: {},
      srDebtThreshold: 2,
    });

    const bufferDate = new Date(`${today}T00:00:00Z`);
    bufferDate.setUTCDate(bufferDate.getUTCDate() + 5);
    const [bufferDay] = await db
      .insert(programDays)
      .values({
        userId,
        date: bufferDate.toISOString().slice(0, 10),
        dayNumber: 3,
        phase: "temel",
        isBuffer: true,
      })
      .returning({ id: programDays.id });

    // Eşiği (2) aşan 3 farklı konuya bağlı, vadesi kesin geçmiş aktif SR maddesi.
    // P1-B: topics global katalog — gerçek kataloğun 3 farklı konusu kullanılır.
    const debtTopics = await pickTopicFixtures(3);
    for (const topic of debtTopics) {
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

    let blocks = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(eq(tasks.programDayId, bufferDay.id), eq(tasks.type, "tekrar"), eq(tasks.title, "Tekrar Temizleme Bloğu")),
      );
    expect(blocks).toHaveLength(1);

    await runFullNightlyClosing(userId);
    blocks = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(eq(tasks.programDayId, bufferDay.id), eq(tasks.type, "tekrar"), eq(tasks.title, "Tekrar Temizleme Bloğu")),
      );
    expect(blocks).toHaveLength(1);
    // İki tam `runFullNightlyClosing` koşusu (S4-A'dan beri adım 5 — içgörü —
    // de her konu için ayrı sorgular çalıştırır) gerçek Supabase üzerinde
    // gözlemlenen ağ gecikmesi değişkenliğiyle global eşiği aşabilir.
  }, 45_000);
});

describe("closeYesterdayIfNeeded — telafi yalnızca hafif adımları çalıştırır", () => {
  it("devir/snapshot/mühür çalışır ama hakimiyet (ağır adım) atlanır", async () => {
    if (!dbAvailable) {
      skipMessage("telafi hafif-adım yolu");
      return;
    }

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

    const [task] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: yesterdayDayId,
        type: "tekrar",
        title: "Telafi görevi",
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    await closeYesterdayIfNeeded(userId);

    // Hafif adımlar çalıştı: devir + mühür.
    const [original] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, task.id));
    expect(original.status).toBe("devredildi");
    const [day] = await db.select({ closedAt: programDays.closedAt }).from(programDays).where(eq(programDays.id, yesterdayDayId));
    expect(day.closedAt).not.toBeNull();

    // Ağır adım (hakimiyet) çalışmadı: user_topic_progress satırı hiç
    // oluşmadı (P1-B — lazy-create; yalnızca stepMastery veya
    // setTopicCompletedCore bir satır yazar, ikisi de telafi yolunda değil).
    const progressRows = await db
      .select()
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(progressRows).toHaveLength(0);

    // Zaten kapanmış bir günde tekrar çağrılırsa no-op'tur (ikinci kez devretmez).
    await closeYesterdayIfNeeded(userId);
    const copies = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.carriedFromTaskId, task.id));
    expect(copies).toHaveLength(1);
  });
});

describe("cross-user izolasyon — Phase1_Multiuser_Migration_Plan.md §10 (eşzamanlı kullanıcılar)", () => {
  it("iki kullanıcının runFullNightlyClosing'i paralel çalışır; hakimiyet/devir/mühür birbirine karışmaz", async () => {
    if (!dbAvailable) {
      skipMessage("cron — eşzamanlı iki kullanıcı");
      return;
    }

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

    const [taskA] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: yesterdayDayId,
        type: "tekrar",
        title: "A'nın dünden kalan tekrarı",
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });
    const [taskB] = await db
      .insert(tasks)
      .values({
        userId: otherUserId,
        programDayId: otherYesterdayDayId,
        type: "tekrar",
        title: "B'nin dünden kalan tekrarı",
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    // Paralel koşu — plan §10 "Eşzamanlı kullanıcılar" kriteri: çapraz etkileşim/kilitlenme olmadan ikisi de doğru kapanır.
    await Promise.all([runFullNightlyClosing(userId), runFullNightlyClosing(otherUserId)]);

    const [aMastery] = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicForA.id)));
    const [bMastery] = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, otherUserId), eq(userTopicProgress.topicId, topicForB.id)));
    expect(aMastery.masteryScore).toBe(50); // 0.625*80
    expect(bMastery.masteryScore).toBe(25); // 0.625*40

    // `stepMastery` global kataloğun TAMAMI için satır yazar (tasarım gereği,
    // bkz. application/cron.ts stepMastery yorumu) — yani A da B'nin
    // konusu için bir satır alır. İzolasyon kanıtı satırın YOKLUĞU değil,
    // B'nin çalışma verisinin A'nın satırına SIZMAMASI: A hiç çalışmadığı
    // B'nin konusunda mastery=0 almalı, B'nin gerçek skoru (25) değil.
    const [aOnBTopic] = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicForB.id)));
    expect(aOnBTopic.masteryScore).toBe(0);
    const [bOnATopic] = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, otherUserId), eq(userTopicProgress.topicId, topicForA.id)));
    expect(bOnATopic.masteryScore).toBe(0);

    const [aTaskAfter] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskA.id));
    const [bTaskAfter] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskB.id));
    expect(aTaskAfter.status).toBe("devredildi");
    expect(bTaskAfter.status).toBe("devredildi");

    const aCopies = await db.select({ programDayId: tasks.programDayId }).from(tasks).where(eq(tasks.carriedFromTaskId, taskA.id));
    const bCopies = await db.select({ programDayId: tasks.programDayId }).from(tasks).where(eq(tasks.carriedFromTaskId, taskB.id));
    expect(aCopies).toHaveLength(1);
    expect(aCopies[0].programDayId).toBe(todayDayId);
    expect(bCopies).toHaveLength(1);
    expect(bCopies[0].programDayId).toBe(otherTodayDayId);

    const [aDay] = await db.select({ closedAt: programDays.closedAt }).from(programDays).where(eq(programDays.id, yesterdayDayId));
    const [bDay] = await db.select({ closedAt: programDays.closedAt }).from(programDays).where(eq(programDays.id, otherYesterdayDayId));
    expect(aDay.closedAt).not.toBeNull();
    expect(bDay.closedAt).not.toBeNull();
  }, 45_000);
});
