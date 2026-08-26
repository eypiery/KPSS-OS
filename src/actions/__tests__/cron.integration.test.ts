import { and, eq, isNull, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import {
  dailyMetrics,
  insights,
  programDays,
  settings,
  srItems,
  studySessions,
  tasks,
  userTopicProgress,
} from "@/db/schema";
import {
  closeYesterdayIfNeeded,
  getPendingWorkItems,
  getRefreshCandidates,
  PER_USER_CATCHUP_LIMIT,
  processWorkItems,
  refreshUserState,
  runFullNightlyClosing,
} from "@/application/cron";
import { setTopicCompletedCore } from "@/application/topics";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect } from "@/db/__tests__/test-db";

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
let userId: string;
let otherUserId: string;
let dbAvailable = false;
let today: string;
let yesterday: string;
let yesterdayDayId: string;
let todayDayId: string;
let otherYesterdayDayId: string;
let otherTodayDayId: string;

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  userId = await createTestAuthUser();
  otherUserId = await createTestAuthUser();
});

afterAll(async () => {
  if (!dbAvailable) return;
  await deleteTestAuthUser(userId).catch(() => {});
  await deleteTestAuthUser(otherUserId).catch(() => {});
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
  // P1-G Exit Gate #1 hijyen düzeltmesi — `insights` daha önce burada
  // TEMİZLENMİYORDU: bu dosyanın testleri `runFullNightlyClosing`/
  // `refreshUserState` (→ stepInsights) çağırdığından, R2-R8 kuralları
  // sessizce `insights` satırı üretebiliyordu; bu, canlı DB'de bulunan
  // 22 orphan `insights` satırının kanıtlanan kök nedeniydi.
  await db.delete(insights).where(eq(insights.userId, userId));
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userId));
  await db.delete(studySessions).where(eq(studySessions.userId, userId));
  await db.delete(srItems).where(eq(srItems.userId, userId));
  await db.delete(tasks).where(eq(tasks.userId, userId));
  await db.delete(programDays).where(eq(programDays.userId, userId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
  await db.delete(settings).where(eq(settings.userId, userId));
  await db.delete(insights).where(eq(insights.userId, otherUserId));
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, otherUserId));
  await db.delete(studySessions).where(eq(studySessions.userId, otherUserId));
  await db.delete(srItems).where(eq(srItems.userId, otherUserId));
  await db.delete(tasks).where(eq(tasks.userId, otherUserId));
  await db.delete(programDays).where(eq(programDays.userId, otherUserId));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, otherUserId));
  await db.delete(settings).where(eq(settings.userId, otherUserId));
});

/** P1-G yeni testleri — paylaşılan userId/otherUserId dışında kendi kullanıcılarını kuran testler için self-cleanup. */
async function cleanupUser(id: string) {
  await db.delete(insights).where(eq(insights.userId, id));
  await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, id));
  await db.delete(studySessions).where(eq(studySessions.userId, id));
  await db.delete(srItems).where(eq(srItems.userId, id));
  await db.delete(tasks).where(eq(tasks.userId, id));
  await db.delete(programDays).where(eq(programDays.userId, id));
  await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, id));
  await db.delete(settings).where(eq(settings.userId, id));
}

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

  /**
   * P4-PERF-C sonrası regresyon — `stepCarryOver`'daki toplu tamamlanan-soru
   * sorgusu, `sql` template'ine ham dizi interpolasyonu ile `= any($1)`
   * üretiyordu; postgres.js/drizzle bunu `any(($1))` (parantezli TEK değer,
   * dizi DEĞİL) olarak bağlıyor — Postgres 42809 ("op ANY/ALL (array)
   * requires array on right side"). Bu, TEK bir `soru_cozumu` task_id için
   * bile hataya düşer (parantezli tek-değer de bir array literali değildir);
   * gerçek üretim hatası 4 parametreyle gözlemlendi. Düzeltme `inArray(...)`
   * kullanır — bu test hem 1 hem de birden çok task_id ile geçmeli.
   */
  it("TEK bir soru_cozumu görevi için tamamlanan soru toplamını doğru hesaplar (regresyon: ANY/tuple)", async () => {
    if (!dbAvailable) {
      skipMessage("cron devir — soru_cozumu tekil");
      return;
    }

    const [topic] = await pickTopicFixtures(1);

    const [task] = await db
      .insert(tasks)
      .values({
        userId,
        programDayId: yesterdayDayId,
        subjectId: topic.subjectId,
        topicId: topic.id,
        type: "soru_cozumu",
        title: "Soru çözümü — tekil",
        targetQuestions: 20,
        status: "bekliyor",
        sortOrder: 1,
      })
      .returning({ id: tasks.id });

    await db.insert(studySessions).values({
      userId,
      subjectId: topic.subjectId,
      topicId: topic.id,
      taskId: task.id,
      questionCount: 8,
      correct: 6,
      wrong: 2,
      blank: 0,
    });

    await runFullNightlyClosing(userId);

    const [original] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, task.id));
    expect(original.status).toBe("devredildi");

    const [copy] = await db
      .select({ targetQuestions: tasks.targetQuestions, status: tasks.status, carryCount: tasks.carryCount })
      .from(tasks)
      .where(eq(tasks.carriedFromTaskId, task.id));
    // 20 hedef - 8 tamamlanan = 12 kalan.
    expect(copy).toMatchObject({ targetQuestions: 12, status: "bekliyor", carryCount: 1 });
  }, 45_000);

  it("BİRDEN FAZLA soru_cozumu görevi için grup toplamları görev bazında doğru ayrışır (regresyon: ANY/tuple)", async () => {
    if (!dbAvailable) {
      skipMessage("cron devir — soru_cozumu çoklu");
      return;
    }

    const [topic] = await pickTopicFixtures(1);

    const [taskPartial, taskDone, taskNoSessions] = await db
      .insert(tasks)
      .values([
        {
          userId,
          programDayId: yesterdayDayId,
          subjectId: topic.subjectId,
          topicId: topic.id,
          type: "soru_cozumu",
          title: "Soru çözümü — kısmi",
          targetQuestions: 20,
          status: "bekliyor",
          sortOrder: 1,
        },
        {
          userId,
          programDayId: yesterdayDayId,
          subjectId: topic.subjectId,
          topicId: topic.id,
          type: "soru_cozumu",
          title: "Soru çözümü — tamamlandı",
          targetQuestions: 10,
          status: "bekliyor",
          sortOrder: 2,
        },
        {
          userId,
          programDayId: yesterdayDayId,
          subjectId: topic.subjectId,
          topicId: topic.id,
          type: "soru_cozumu",
          title: "Soru çözümü — hiç session yok",
          targetQuestions: 5,
          status: "bekliyor",
          sortOrder: 3,
        },
      ])
      .returning({ id: tasks.id });

    // Kısmi görev: 3+5=8 tamamlanan (iki ayrı session — birikimli SUM doğrulaması).
    await db.insert(studySessions).values([
      {
        userId,
        subjectId: topic.subjectId,
        topicId: topic.id,
        taskId: taskPartial.id,
        questionCount: 3,
        correct: 2,
        wrong: 1,
        blank: 0,
      },
      {
        userId,
        subjectId: topic.subjectId,
        topicId: topic.id,
        taskId: taskPartial.id,
        questionCount: 5,
        correct: 4,
        wrong: 1,
        blank: 0,
      },
      // Tamamlanan görev: hedefin tamamı karşılanmış (remaining <= 0 → carry yok).
      {
        userId,
        subjectId: topic.subjectId,
        topicId: topic.id,
        taskId: taskDone.id,
        questionCount: 10,
        correct: 9,
        wrong: 1,
        blank: 0,
      },
    ]);
    // taskNoSessions — bilerek hiç study_sessions satırı yok (completedByTaskId'de karşılığı yok, 0 varsayılmalı).

    await runFullNightlyClosing(userId);

    const [partialAfter] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskPartial.id));
    expect(partialAfter.status).toBe("devredildi");
    const [partialCopy] = await db
      .select({ targetQuestions: tasks.targetQuestions })
      .from(tasks)
      .where(eq(tasks.carriedFromTaskId, taskPartial.id));
    // 20 hedef - 8 (3+5) tamamlanan = 12 kalan.
    expect(partialCopy).toMatchObject({ targetQuestions: 12 });

    const [doneAfter] = await db.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskDone.id));
    expect(doneAfter.status).toBe("bekliyor"); // remaining<=0 → no_carry, devredilmez.
    const doneCopies = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.carriedFromTaskId, taskDone.id));
    expect(doneCopies).toHaveLength(0);

    const [noSessionsAfter] = await db
      .select({ status: tasks.status })
      .from(tasks)
      .where(eq(tasks.id, taskNoSessions.id));
    expect(noSessionsAfter.status).toBe("devredildi");
    const [noSessionsCopy] = await db
      .select({ targetQuestions: tasks.targetQuestions })
      .from(tasks)
      .where(eq(tasks.carriedFromTaskId, taskNoSessions.id));
    // 5 hedef - 0 tamamlanan = 5 kalan (task_id eşleşen session yok).
    expect(noSessionsCopy).toMatchObject({ targetQuestions: 5 });
  }, 45_000);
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

    // Ağır adım (hakimiyet) çalışmadı: `closeYesterdayIfNeeded` (telafi)
    // `refreshUserState`/`stepMastery`'yi hiç çağırmaz. P1-G Exit Gate #2 —
    // yukarıdaki `studySessions` INSERT'i artık (0028'in invalidation
    // trigger'ı sayesinde) KENDİ BAŞINA bir `user_topic_progress` stub
    // satırı yaratır (dirty, `mastery_calculated_at=NULL`) — bu telafi'nin
    // DEĞİL, trigger'ın etkisi. Asıl kanıtlanması gereken: bu satır bir
    // GERÇEK hesaplama DEĞİL, boş bir stub (`mastery_score` varsayılan 0,
    // `mastery_calculated_at` hâlâ NULL).
    const [progressRow] = await db
      .select({ masteryCalculatedAt: userTopicProgress.masteryCalculatedAt, masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(progressRow.masteryCalculatedAt).toBeNull();
    expect(progressRow.masteryScore).toBe(0);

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

    // P1-G (R9 — dirty-topic mastery): `stepMastery` artık global kataloğun
    // TAMAMI için değil, yalnızca gerçekten dirty (girdisi olan) konular
    // için satır yazar. İzolasyon kanıtı artık DAHA GÜÇLÜ: A hiç
    // çalışmadığı B'nin konusu için HİÇ satır ALMAMALI (mastery=0 bir satır
    // değil, satırın YOKLUĞU) — B'nin çalışma verisi A'nın progress'ine
    // hiçbir şekilde sızmaz.
    const aOnBTopic = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicForB.id)));
    expect(aOnBTopic).toHaveLength(0);
    const bOnATopic = await db
      .select({ masteryScore: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, otherUserId), eq(userTopicProgress.topicId, topicForA.id)));
    expect(bOnATopic).toHaveLength(0);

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

describe("getPendingWorkItems + processWorkItems — backlog yakınsaması (Faz 8, PER_USER_CATCHUP_LIMIT=2)", () => {
  it("5 günlük backlog, ardışık invocation'larda 2'şer 2'şer (sonda 1) kapanır", async () => {
    if (!dbAvailable) {
      skipMessage("backlog yakınsaması");
      return;
    }

    const backlogUserId = await createTestAuthUser();
    const dates: string[] = [];
    for (let i = 5; i >= 1; i--) {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - i);
      dates.push(d.toISOString().slice(0, 10));
    }
    for (let i = 0; i < dates.length; i++) {
      await db.insert(programDays).values({ userId: backlogUserId, date: dates[i], dayNumber: i + 1, phase: "temel" });
    }

    try {
      let items = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50);
      let mine = items.filter((i) => i.userId === backlogUserId);
      expect(mine.map((i) => i.closingDate)).toEqual([dates[0], dates[1]]);
      await processWorkItems(mine);

      let open = await db
        .select({ id: programDays.id })
        .from(programDays)
        .where(and(eq(programDays.userId, backlogUserId), isNull(programDays.closedAt)));
      expect(open).toHaveLength(3);

      items = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50);
      mine = items.filter((i) => i.userId === backlogUserId);
      expect(mine.map((i) => i.closingDate)).toEqual([dates[2], dates[3]]);
      await processWorkItems(mine);

      open = await db
        .select({ id: programDays.id })
        .from(programDays)
        .where(and(eq(programDays.userId, backlogUserId), isNull(programDays.closedAt)));
      expect(open).toHaveLength(1);

      items = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 50);
      mine = items.filter((i) => i.userId === backlogUserId);
      expect(mine.map((i) => i.closingDate)).toEqual([dates[4]]);
      await processWorkItems(mine);

      open = await db
        .select({ id: programDays.id })
        .from(programDays)
        .where(and(eq(programDays.userId, backlogUserId), isNull(programDays.closedAt)));
      expect(open).toHaveLength(0);
    } finally {
      await cleanupUser(backlogUserId);
      await deleteTestAuthUser(backlogUserId).catch(() => {});
    }
  }, 45_000);
});

describe("getPendingWorkItems — fairness (Faz 8, rn-first ordering)", () => {
  it("ağır backlog kullanıcı toplam batch bütçesini tüketip normal kullanıcıları aç bırakmaz", async () => {
    if (!dbAvailable) {
      skipMessage("fairness");
      return;
    }

    const heavyUserId = await createTestAuthUser();
    const normal1Id = await createTestAuthUser();
    const normal2Id = await createTestAuthUser();

    const heavyDates: string[] = [];
    for (let i = 5; i >= 1; i--) {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - i);
      heavyDates.push(d.toISOString().slice(0, 10));
    }
    for (let i = 0; i < heavyDates.length; i++) {
      await db.insert(programDays).values({ userId: heavyUserId, date: heavyDates[i], dayNumber: i + 1, phase: "temel" });
    }
    await db.insert(programDays).values({ userId: normal1Id, date: yesterday, dayNumber: 1, phase: "temel" });
    await db.insert(programDays).values({ userId: normal2Id, date: yesterday, dayNumber: 1, phase: "temel" });

    try {
      // Önce sınırsıza yakın bir sorguyla kaç FARKLI kullanıcının rn=1 (en
      // az bir bekleyen günü) olduğunu belirle — bu tam olarak rn=1 satır
      // sayısına eşittir. totalLimit'i BUNA eşitlemek, aynı closing_date'e
      // sahip satırlar arası tie-break sırasından bağımsız olarak TÜM
      // rn=1 satırlarının sığıp hiçbir rn=2 satırının sığmamasını garanti
      // eder (deterministik test).
      const discovery = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, 1000);
      const rn1UserCount = new Set(discovery.map((i) => i.userId)).size;

      const items = await getPendingWorkItems(PER_USER_CATCHUP_LIMIT, rn1UserCount);
      const testUserIds: string[] = [heavyUserId, normal1Id, normal2Id];
      const mine = items.filter((i) => testUserIds.includes(i.userId));

      const heavyItems = mine.filter((i) => i.userId === heavyUserId);
      const normal1Items = mine.filter((i) => i.userId === normal1Id);
      const normal2Items = mine.filter((i) => i.userId === normal2Id);

      expect(normal1Items).toHaveLength(1);
      expect(normal2Items).toHaveLength(1);
      expect(heavyItems).toHaveLength(1);
      expect(heavyItems[0].closingDate).toBe(heavyDates[0]);
    } finally {
      await cleanupUser(heavyUserId);
      await cleanupUser(normal1Id);
      await cleanupUser(normal2Id);
      await deleteTestAuthUser(heavyUserId).catch(() => {});
      await deleteTestAuthUser(normal1Id).catch(() => {});
      await deleteTestAuthUser(normal2Id).catch(() => {});
    }
  }, 30_000);
});

describe("refreshUserState — R9 dirty-topic hakimiyet (Acceptance Test A/B/C)", () => {
  it("A — Fresh user (progress=0, activity=0): nightly sonrası progress=0 kalır", async () => {
    if (!dbAvailable) {
      skipMessage("R9 fresh user");
      return;
    }

    await refreshUserState(userId);

    const rows = await db.select().from(userTopicProgress).where(eq(userTopicProgress.userId, userId));
    expect(rows).toHaveLength(0);
  });

  it("B — Historical ama değişmemiş: mastery_calculated_at sonrası girdi değişmemiş konular candidate=0 (yeniden yazılmaz)", async () => {
    if (!dbAvailable) {
      skipMessage("R9 historical unchanged");
      return;
    }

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

    // İkinci refresh — HİÇBİR yeni aktivite yok.
    await refreshUserState(userId);

    const after = await db
      .select({
        topicId: userTopicProgress.topicId,
        masteryCalculatedAt: userTopicProgress.masteryCalculatedAt,
        masteryScore: userTopicProgress.masteryScore,
      })
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, userId));
    expect(after).toHaveLength(5); // yeni satır YOK — 100 (ya da burada 5) row rewrite yok

    const beforeByTopic = new Map(before.map((r) => [r.topicId, r]));
    for (const row of after) {
      const prev = beforeByTopic.get(row.topicId)!;
      expect(row.masteryCalculatedAt?.getTime()).toBe(prev.masteryCalculatedAt?.getTime());
      expect(row.masteryScore).toBe(prev.masteryScore);
    }
  }, 30_000);

  it("C — İki dirty konu: yalnız 2 yeni aktiviteli konu candidate olur, geri kalan 5 konuya dokunulmaz", async () => {
    if (!dbAvailable) {
      skipMessage("R9 two dirty");
      return;
    }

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
    expect(after).toHaveLength(7); // 5 eski + 2 yeni; 104'ün tamamı DEĞİL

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

describe("study_sessions DELETE → trg_ss_invalidate_mastery (silme boşluğu kapatma, migration 0025)", () => {
  it("bir konunun TEK study_sessions'ı silinince mastery_calculated_at NULL olur; bir sonraki refresh 0'a yeniden hesaplar", async () => {
    if (!dbAvailable) {
      skipMessage("study-session delete invalidation");
      return;
    }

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
    expect(row.masteryScore).toBe(50); // 0.625*80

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

  // P1-G Exit Gate #1 (migration 0027) — trg_ss_invalidate_mastery()
  // SECURITY DEFINER oldu (owner postgres). Bu test, elevated privilege'in
  // cross-user escalation ÜRETMEDİĞİNİN kanıtı: silme RLS-scoped
  // `withRlsDb` (gerçek `authenticated` bağlamı, supabase_auth_admin DEĞİL)
  // altında yapılıyor; yalnızca silen kullanıcının KENDİ
  // mastery_calculated_at'i sıfırlanmalı, AYNI konudaki başka kullanıcının
  // satırı bit bile değişmemeli.
  it("cross-user izolasyon: A'nın study_session silmesi yalnız A'nın mastery_calculated_at'ini sıfırlar, B'nin aynı konudaki progress'i değişmez (SECURITY DEFINER escalation kanıtı)", async () => {
    if (!dbAvailable) {
      skipMessage("study-session delete invalidation — cross-user izolasyon");
      return;
    }

    const [topic] = await pickTopicFixtures(1);
    const [sessionA] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 20, correct: 16, wrong: 4, blank: 0 })
      .returning({ id: studySessions.id });
    await db
      .insert(studySessions)
      .values({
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

describe("setTopicCompletedCore — mastery_calculated_at'a dokunmaz (Faz 7)", () => {
  it("isCompleted güncellemesi mastery watermark'ını bozmaz", async () => {
    if (!dbAvailable) {
      skipMessage("setTopicCompletedCore mastery watermark");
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
    // P1-G Exit Gate #2 — bu topic için ÖNCEDEN aktif bir "konu" sr_item'ı
    // kur: `setTopicCompletedCore`nin isCompleted false→true UPDATE'i
    // `trg_topic_create_sr`i tetikler, o da (yalnızca aktif bir "konu"
    // sr_item'ı HENÜZ yoksa) TAZE bir tane açar — 0028'in yeni
    // invalidation trigger'ı bu TAZE sr_item INSERT'ini gerçek bir mastery
    // input'u sayıp (doğru şekilde) mastery'yi dirty yapardı. Bu testin
    // amacı setTopicCompletedCore'un KENDİ UPDATE'ini izole etmek olduğundan,
    // `trg_topic_create_sr`'nin "not exists" guard'ını burada BİLEREK
    // önceden dolduruyoruz.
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
  });
});

describe("konu SR transition → dirty detection (status-bağımsız, Faz 5 'KRİTİK SR DETAYI')", () => {
  it("aktif→kalici geçişi (yeni girdi eklenmeden, yalnız updated_at değişimiyle) mastery'yi dirty yapar", async () => {
    if (!dbAvailable) {
      skipMessage("SR transition dirty detection");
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
    const [srItem] = await db
      .insert(srItems)
      .values({ userId, refType: "konu", topicId: topic.id, currentStep: 1, nextReviewDate: today, status: "aktif" })
      .returning({ id: srItems.id });

    await refreshUserState(userId);

    const [before] = await db
      .select({ masteryScore: userTopicProgress.masteryScore, masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    // srLevelScore(step=1, aktif) = 20 → 0.625*80 + 0.375*20 = 57.5 → 58
    expect(before.masteryScore).toBe(58);

    await db.update(srItems).set({ status: "kalici" }).where(eq(srItems.id, srItem.id));

    await refreshUserState(userId);

    const [after] = await db
      .select({ masteryScore: userTopicProgress.masteryScore, masteryCalculatedAt: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    // srLevelScore(kalici) = 100 → 0.625*80 + 0.375*100 = 87.5 → 88
    expect(after.masteryScore).toBe(88);
    expect(after.masteryCalculatedAt!.getTime()).toBeGreaterThan(before.masteryCalculatedAt!.getTime());
  }, 30_000);
});

describe("refreshUserState — programı bitmiş kullanıcı (Faz 4 regresyon)", () => {
  it("pending closeSingleDay work item'ı olmayan kullanıcı yine refresh scheduler adayı olur ve refresh alır", async () => {
    if (!dbAvailable) {
      skipMessage("refresh program sonrası");
      return;
    }

    const endedUserId = await createTestAuthUser();
    // `settings` satırı = "provizyon tamamlanmış kullanıcı" SSoT'si — pending
    // program_day YOK (program bitmiş/hiç kurulmamış senaryosu).
    await db.insert(settings).values({ userId: endedUserId, targetNetTotal: "80.00", targetNets: {} });

    try {
      // P1-G Exit Gate #3 — taze `settings` satırı `last_refresh_date IS
      // NULL` olduğundan daily-floor eligibility ile aday listesine girer
      // (eski koşulsuz `getActiveUserIds()`'in yerini alan bounded/fair
      // scheduler — `getRefreshCandidates` yeterince yüksek limitlerle).
      const candidates = await getRefreshCandidates({ priorityLimit: 1000, totalLimit: 1000 });
      expect(candidates).toContain(endedUserId);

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
