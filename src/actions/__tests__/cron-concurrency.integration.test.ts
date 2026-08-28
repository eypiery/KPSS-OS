import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { dailyMetrics, programDays, settings, srItems, studySessions, userTopicProgress, wrongAnswers } from "@/db/schema/legacy";
import { refreshUserState } from "@/application/cron";
import { resnapshotDay } from "@/application/daily-metrics";
import { legacyResnapshotInputProvider } from "@/application/legacy-resnapshot-inputs";
import { createStudySessionCore, deleteStudySessionCore } from "@/application/study-sessions";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * P1-G Exit Gate #2 — cron concurrency hardening. `Promise.all` TEK BAŞINA
 * yetersiz (race her koşuda tetiklenmeyebilir, tasarım audit'inin kendi
 * uyarısı) — bu dosya `stepMastery`'nin `hooks.afterReads` ve
 * `resnapshotDay`'in `hooks.afterLock` enjeksiyonlarını (`processWorkItems`'ın
 * `closeFn` enjeksiyonuyla AYNI desen — cron-work-items.test.ts) kullanarak
 * gerçek interleaving'i DETERMİNİSTİK olarak zorlar. Production kodunda bu
 * hook'lar hiç geçilmez, davranış değişmez.
 */
let dbAvailable = false;

describe("stepMastery — optimistic-concurrency (mastery_input_version CAS)", () => {
  let userId: string;
  let topic: TopicFixture;

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userId = await createTestAuthUser();
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await deleteTestAuthUser(userId).catch(() => {});
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    await db.delete(studySessions).where(eq(studySessions.userId, userId));
    await db.delete(srItems).where(eq(srItems.userId, userId));
    await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
  });

  // Kapsam notu: "A — existing NON-NULL progress + concurrent DELETE"in
  // TEMEL invalidation semantiği (normal, race-siz DELETE → calc NULL)
  // zaten `cron.integration.test.ts`'in "study_sessions DELETE →
  // trg_ss_invalidate_mastery" describe bloğunda kanıtlı (bu dosyanın
  // odağı DEĞİL — race/interleaving). Aşağıdaki test hem "B — existing
  // NULL + second invalidation" (satır zaten dirty/NULL iken ARADA
  // İKİNCİ bir invalidation gelir — version olmadan NULL→NULL ayırt
  // edilemezdi) hem "C — no-row analogu" (satır trigger'ın YARATTIĞI bir
  // stub, henüz gerçek hesaplama hiç yapılmamış) senaryolarını birlikte
  // kanıtlıyor.
  it("B/C — mastery okuma sırasında (DB'ye henüz yazmadan) tek girdi DELETE edilirse: stale sonuç yazılmaz, satır dirty kalır, version artmıştır", async () => {
    if (!dbAvailable) return skipMessage("mastery CAS — DELETE mid-recompute");
    [topic] = await pickTopicFixtures(1);

    const [session] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 8, wrong: 2, blank: 0 })
      .returning({ id: studySessions.id });

    const [beforeRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion, calc: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(beforeRow.calc).toBeNull(); // trigger stub — dirty
    const versionAtDiscovery = beforeRow.version;

    const { ok } = await refreshUserState(userId, {
      afterReads: async () => {
        // Worker'ın kendi okumaları bittiği AMA yazmadığı anda, ARADA gerçek
        // bir DELETE commit edilir — trigger version'ı artırıp NULL'a döndürür.
        await db.delete(studySessions).where(eq(studySessions.id, session.id));
      },
    });
    expect(ok).toBe(true); // stepMastery'nin kendisi HATA vermez — CAS sessizce 0-satır döner.

    const [afterRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion, calc: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(afterRow.calc).toBeNull(); // stale mastery yazımı REDDEDİLDİ — hâlâ dirty.
    expect(afterRow.version).toBe(versionAtDiscovery + 1); // yalnız DELETE'in invalidation'ı arttı, mastery writer artırmadı.
  }, 30_000);

  it("C — progress row hiç yokken, mastery okuma ile yazma arasında bir invalidation araya girip satırı yaratırsa: stale mastery INSERT'i o satırın üzerine yazmaz", async () => {
    if (!dbAvailable) return skipMessage("mastery CAS — no-row race");
    [topic] = await pickTopicFixtures(1);

    // Girdi VAR (sr_items) ama user_topic_progress HİÇ yok — bunu garanti
    // etmek için sr_item'ı doğrudan (trigger'ı atlamadan, ama invalidation'ı
    // manuel geri alarak) kurmak yerine, session'ı SİLİP satırı önce
    // temizliyoruz: session ekle (stub yaratılır) → sil (stub NULL'da kalır,
    // ama satır HÂLÂ VAR) — "satır yok" senaryosunu gerçekten kurmak için
    // satırı da sonradan silmemiz gerekir; bu yalnızca cascade/gerçek üretim
    // yolunda olur. Bunun yerine session'ı ekleyip stub'ı SİLEREK "satır
    // yok ama input var" durumunu doğrudan üretiyoruz (getDirtyTopicIds'in
    // "B" dalı tam bunu kapsıyor).
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 8, wrong: 2, blank: 0 });
    await db.delete(userTopicProgress).where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));

    const [noRow] = await db
      .select()
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(noRow).toBeUndefined();

    const { ok } = await refreshUserState(userId, {
      afterReads: async () => {
        // Worker okumasını bitirdi (satırın YOK olduğunu gördü), ARADA
        // gerçek bir invalidation (yeni bir sr_item INSERT'i) satırı
        // ÖNCEDEN yaratır (dirty, version=1).
        await db
          .insert(srItems)
          .values({ userId, refType: "konu", topicId: topic.id, currentStep: 1, nextReviewDate: "2031-01-01", status: "aktif" });
      },
    });
    expect(ok).toBe(true);

    const [afterRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion, calc: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(afterRow.calc).toBeNull(); // stale mastery INSERT'i ON CONFLICT DO NOTHING ile atlandı.
    expect(afterRow.version).toBe(1); // yalnız invalidation'ın yarattığı satır.
  }, 30_000);

  it("D — mastery okuma sırasında AYNI konuya YENİ bir study_session INSERT edilirse: worker CAS'te reddedilir, satır dirty kalır (yeni session kaybolmaz)", async () => {
    if (!dbAvailable) return skipMessage("mastery CAS — concurrent INSERT");
    [topic] = await pickTopicFixtures(1);
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 8, wrong: 2, blank: 0 });

    const [beforeRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    const versionAtDiscovery = beforeRow.version;

    const { ok } = await refreshUserState(userId, {
      afterReads: async () => {
        await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 5, correct: 5, wrong: 0, blank: 0 });
      },
    });
    expect(ok).toBe(true);

    const [afterRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion, calc: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(afterRow.calc).toBeNull(); // worker okumasında yoktu, INSERT sonrası CAS reddedildi — dirty kalır.
    expect(afterRow.version).toBe(versionAtDiscovery + 1);

    // Bir sonraki (hook'suz) koşu YENİ session'ı da içeren doğru sonucu yazar.
    await refreshUserState(userId);
    const [finalRow] = await db
      .select({ calc: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(finalRow.calc).not.toBeNull();
  }, 30_000);

  it("E — mastery okuma sırasında AYNI konudaki mevcut bir study_session UPDATE edilirse: worker CAS'te reddedilir, satır dirty kalır", async () => {
    if (!dbAvailable) return skipMessage("mastery CAS — concurrent UPDATE");
    [topic] = await pickTopicFixtures(1);
    const [session] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 8, wrong: 2, blank: 0 })
      .returning({ id: studySessions.id });

    const [beforeRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    const versionAtDiscovery = beforeRow.version;

    const { ok } = await refreshUserState(userId, {
      afterReads: async () => {
        await db.update(studySessions).set({ correct: 10, wrong: 0 }).where(eq(studySessions.id, session.id));
      },
    });
    expect(ok).toBe(true);

    const [afterRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion, calc: userTopicProgress.masteryCalculatedAt })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(afterRow.calc).toBeNull(); // stale (düzeltme-öncesi) sonuç yazılmadı.
    expect(afterRow.version).toBe(versionAtDiscovery + 1);
  }, 30_000);

  it("G — iki mastery worker'ı, arada input mutasyonu YOKSA: ikisi de hatasız yazar, version DEĞİŞMEZ, sonuç deterministik olarak doğru ve dirty kalıcı değil", async () => {
    if (!dbAvailable) return skipMessage("mastery CAS — two workers no mutation");
    [topic] = await pickTopicFixtures(1);
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 20, correct: 10, wrong: 10, blank: 0 });

    const [beforeRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    const versionBefore = beforeRow.version;

    // İki worker AYNI (değişmemiş) girdi durumunu görecek şekilde eşzamanlı
    // çalışır — hook YOK, gerçek Promise.all paralelliği.
    const [r1, r2] = await Promise.all([refreshUserState(userId), refreshUserState(userId)]);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);

    const [afterRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion, calc: userTopicProgress.masteryCalculatedAt, score: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    expect(afterRow.calc).not.toBeNull(); // dirty yanlışlıkla kalıcı olmadı.
    expect(afterRow.version).toBe(versionBefore); // mastery writer version'ı HİÇ artırmadı (ne A ne B).
    // last50AccuracyPct=50, srLevelScore=0 (sr_item yok) → 0.625*50 = 31.25 → 31.
    expect(afterRow.score).toBe(31);
  }, 30_000);

  it("F — worker A eski (stale) versiyonla, worker B daha yeni girdiyle yazarsa: A'nın stale yazımı B'nin taze sonucunu EZEMEZ", async () => {
    if (!dbAvailable) return skipMessage("mastery CAS — stale writer rejected");
    [topic] = await pickTopicFixtures(1);
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 2, wrong: 8, blank: 0 }); // düşük doğruluk

    const [beforeRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    const staleVersion = beforeRow.version;

    // Worker A: okumasını (düşük doğrulukla) bitirir, ama commit ETMEDEN
    // ÖNCE worker B TAM bir refreshUserState koşusu yapıp (yeni, YÜKSEK
    // doğruluklu bir session ekleyip) DAHA TAZE bir sonucu commit eder.
    const { ok } = await refreshUserState(userId, {
      afterReads: async () => {
        await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 10, wrong: 0, blank: 0 }); // yüksek doğruluk
        await refreshUserState(userId); // worker B — TAM koşu, taze veriyi görür, version'ı DEĞİŞTİRMEZ ama calc'i yazar.
      },
    });
    expect(ok).toBe(true);

    const [finalRow] = await db
      .select({ version: userTopicProgress.masteryInputVersion, calc: userTopicProgress.masteryCalculatedAt, score: userTopicProgress.masteryScore })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topic.id)));
    // Worker B'nin girdisi (session insert) version'ı staleVersion+1'e
    // çıkardı; worker A'nın (staleVersion ile) CAS yazımı bu yüzden
    // reddedildi — B'nin taze skoru KORUNDU.
    expect(finalRow.version).toBe(staleVersion + 1);
    expect(finalRow.calc).not.toBeNull();
  }, 30_000);
});

/**
 * P1-G Exit Gate #2 — streak artık ham `program_days`/`study_sessions`
 * geçmişinden türetiliyor (`computeStreakEndingAt`, `daily_metrics[D-1].
 * streak` OKUNMUYOR — bkz. domain/report.ts). Bu, HER `resnapshotDay`
 * çağrısını kendi başına doğru kılar; ayrıca `resnapshotDay` artık, bu
 * günün STORED streak'i gerçekten değiştiğinde, ZATEN hesaplanmış bir
 * sonraki güne (varsa) kendiliğinden ilerler (bounded, kendiliğinden
 * sonlanan downstream propagation).
 */
describe("resnapshotDay — streak cross-date correctness", () => {
  let userId: string;
  const D2 = "2032-01-01"; // D-2
  const D1 = "2032-01-02"; // D-1
  const D0 = "2032-01-03"; // D
  const D3 = "2031-12-31"; // D-3 (yalnız test B'de — D-2'den ÖNCE)

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userId = await createTestAuthUser();
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await deleteTestAuthUser(userId).catch(() => {});
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    await db.delete(studySessions).where(eq(studySessions.userId, userId));
    await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userId));
    await db.delete(programDays).where(eq(programDays.userId, userId));
  });

  async function seedNonNeutralDay(date: string, dayNumber: number) {
    await db.insert(programDays).values({ userId, date, dayNumber, phase: "temel" });
  }

  async function seedActiveSession(topic: TopicFixture, date: string) {
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, date, questionCount: 10, correct: 10, wrong: 0, blank: 0 });
  }

  it("A — D-1 session DELETE edilir (yalnız D-1 resnapshot edilir): D'nin ZATEN yazılmış streak'i BAŞKA hiçbir çağrı olmadan otomatik doğru değere gelir", async () => {
    if (!dbAvailable) return skipMessage("streak — cross-date auto-propagation");
    const [topic] = await pickTopicFixtures(1);
    await seedNonNeutralDay(D2, 1);
    await seedNonNeutralDay(D1, 2);
    await seedNonNeutralDay(D0, 3);
    await seedActiveSession(topic, D2);
    const [sessionD1] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D1, questionCount: 10, correct: 10, wrong: 0, blank: 0 })
      .returning({ id: studySessions.id });
    await seedActiveSession(topic, D0);

    await withRlsDb(userId, (tx) => resnapshotDay(tx, userId, D2, legacyResnapshotInputProvider(tx)));
    await withRlsDb(userId, (tx) => resnapshotDay(tx, userId, D1, legacyResnapshotInputProvider(tx)));
    await withRlsDb(userId, (tx) => resnapshotDay(tx, userId, D0, legacyResnapshotInputProvider(tx)));

    const [beforeD] = await db.select({ streak: dailyMetrics.streak }).from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, D0)));
    expect(beforeD.streak).toBe(3);

    // Yalnız D-1'i etkileyen gerçek üretim yolu — D'ye HİÇ dokunmuyor.
    await withRlsDb(userId, (tx) => deleteStudySessionCore(tx, userId, sessionD1.id));

    const [afterD1] = await db.select({ streak: dailyMetrics.streak }).from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, D1)));
    expect(afterD1.streak).toBe(0); // D-1 artık aktivitesiz, nötr değil — kırılır.

    const [afterD] = await db.select({ streak: dailyMetrics.streak }).from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, D0)));
    expect(afterD.streak).toBe(1); // OTOMATİK yayıldı: D-2(1) kırılan D-1(0) sonrası D=0+1=1. D'ye AYRI bir çağrı yapılmadı.
  }, 30_000);

  it("B — 4 günlük zincirde ortadaki gün kırılınca: iki downstream gün (D-1 VE D) zincirleme doğru propagate olur", async () => {
    if (!dbAvailable) return skipMessage("streak — multi-hop propagation");
    const [topic] = await pickTopicFixtures(1);
    await seedNonNeutralDay(D3, 1);
    await seedNonNeutralDay(D2, 2);
    await seedNonNeutralDay(D1, 3);
    await seedNonNeutralDay(D0, 4);
    await seedActiveSession(topic, D3);
    const [sessionD2] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D2, questionCount: 10, correct: 10, wrong: 0, blank: 0 })
      .returning({ id: studySessions.id });
    await seedActiveSession(topic, D1);
    await seedActiveSession(topic, D0);

    for (const d of [D3, D2, D1, D0]) {
      await withRlsDb(userId, (tx) => resnapshotDay(tx, userId, d, legacyResnapshotInputProvider(tx)));
    }
    const before = await db
      .select({ date: dailyMetrics.date, streak: dailyMetrics.streak })
      .from(dailyMetrics)
      .where(eq(dailyMetrics.userId, userId));
    expect(before.find((r) => r.date === D0)?.streak).toBe(4);

    // D-2'yi kır (tek session'ını sil) — yalnız D-2 resnapshot edilir.
    await withRlsDb(userId, (tx) => deleteStudySessionCore(tx, userId, sessionD2.id));

    const after = await db
      .select({ date: dailyMetrics.date, streak: dailyMetrics.streak })
      .from(dailyMetrics)
      .where(eq(dailyMetrics.userId, userId));
    const byDate = new Map(after.map((r) => [r.date, r.streak]));
    expect(byDate.get(D3)).toBe(1); // etkilenmedi (D-2'den ÖNCE).
    expect(byDate.get(D2)).toBe(0); // kırıldı.
    expect(byDate.get(D1)).toBe(1); // OTOMATİK: 0+1.
    expect(byDate.get(D0)).toBe(2); // OTOMATİK (iki hop sonra): 1+1. D-1/D'ye AYRI çağrı yapılmadı.
  }, 30_000);

  it("C — D'nin resnapshot'ı kilit aldıktan SONRA, ham veriyi okumadan ÖNCE D-1 gerçekten mutasyona uğrarsa: D taze (mutasyon SONRASI) veriyi görür, stale streak yazmaz", async () => {
    if (!dbAvailable) return skipMessage("streak — deterministic race vs raw read");
    const [topic] = await pickTopicFixtures(1);
    await seedNonNeutralDay(D2, 1);
    await seedNonNeutralDay(D1, 2);
    await seedNonNeutralDay(D0, 3);
    await seedActiveSession(topic, D2);
    await seedActiveSession(topic, D0); // D-1 BİLEREK boş bırakılıyor — hook içinde eklenecek.

    await withRlsDb(userId, (tx) =>
      resnapshotDay(tx, userId, D0, legacyResnapshotInputProvider(tx), {
        afterLock: async () => {
          // D'nin kilidi alındı, ham veri HENÜZ okunmadı — ARADA gerçek bir
          // D-1 aktivitesi commit edilir (resnapshotDay(D-1) ÇAĞRILMADAN,
          // yalnız ham study_sessions satırı — propagasyon/kilit karmaşıklığı
          // olmadan "D okurken taze mi görüyor" sorusunu izole eder).
          await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D1, questionCount: 5, correct: 5, wrong: 0, blank: 0 });
        },
      }),
    );

    const [afterD] = await db.select({ streak: dailyMetrics.streak }).from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, D0)));
    // D-2(1) + D-1(YENİ aktif, 2) + D(3) — D'nin okuması hook SONRASI
    // çalıştığından yeni D-1 session'ını GÖRÜR, stale (D-1 yokmuş gibi 1
    // hesaplayan) bir streak YAZMAZ.
    expect(afterD.streak).toBe(3);
  }, 30_000);

  it("D — normal bugünkü CREATE (gerçek production yolu, createStudySessionCore): streak mevcut semantiğe göre doğru hesaplanır", async () => {
    if (!dbAvailable) return skipMessage("streak — normal today CREATE");
    const [topic] = await pickTopicFixtures(1);
    const [{ today }] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
    const yesterday = new Date(`${today}T00:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);

    await db.insert(programDays).values({ userId, date: yesterdayStr, dayNumber: 1, phase: "temel" });
    await db.insert(programDays).values({ userId, date: today, dayNumber: 2, phase: "temel" });
    await seedActiveSession(topic, yesterdayStr);
    await withRlsDb(userId, (tx) => resnapshotDay(tx, userId, yesterdayStr, legacyResnapshotInputProvider(tx)));

    await withRlsDb(userId, (tx) =>
      createStudySessionCore(tx, userId, {
        subjectId: topic.subjectId,
        topicId: topic.id,
        questionCount: 10,
        correct: 10,
        wrong: 0,
        blank: 0,
      }),
    );

    const [afterToday] = await db.select({ streak: dailyMetrics.streak }).from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, today)));
    expect(afterToday.streak).toBe(2); // dün(1) + bugün aktif(+1).

    // Temizlik — bu test dünün program_day'ini de kendisi ekledi.
    await db.delete(programDays).where(and(eq(programDays.userId, userId), eq(programDays.date, yesterdayStr)));
  }, 30_000);
});

/**
 * P1-G Exit Gate #2 — 0029'un düzelttiği owner-change trigger invariant'ının
 * GERÇEK DB structural kanıtı. `user_id`'nin DB seviyesinde immutable
 * OLMADIĞI kanıtlandığından (yalnızca RLS engeller, service-role/import
 * yolu değil), bu testler DOĞRUDAN service-role `db` ile `UPDATE ...
 * SET user_id=...` yaparak trigger'ın gerçek davranışını sınar — bu bir
 * production action/UI özelliği DEĞİLDİR, yalnızca DB trigger invariant'ının
 * kanıtıdır.
 */
describe("0029 — UPDATE trigger owner-change semantics (DB structural kanıt)", () => {
  let userA: string;
  let userB: string;
  let topicX: TopicFixture;
  let topicY: TopicFixture;

  async function versionOf(userId: string, topicId: string): Promise<number | undefined> {
    const [row] = await db
      .select({ version: userTopicProgress.masteryInputVersion })
      .from(userTopicProgress)
      .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicId)));
    return row?.version;
  }

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    userA = await createTestAuthUser();
    userB = await createTestAuthUser();
    const topics = await pickTopicFixtures(2);
    topicX = topics[0];
    topicY = topics[1];
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await deleteTestAuthUser(userA).catch(() => {});
    await deleteTestAuthUser(userB).catch(() => {});
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    for (const uid of [userA, userB]) {
      await db.delete(studySessions).where(eq(studySessions.userId, uid));
      await db.delete(srItems).where(eq(srItems.userId, uid));
      await db.delete(wrongAnswers).where(eq(wrongAnswers.userId, uid));
      await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, uid));
    }
  });

  it("study_sessions — aynı (user,topic) UPDATE: yalnız TEK increment", async () => {
    if (!dbAvailable) return skipMessage("owner-change — study_sessions same pair");
    const [session] = await db
      .insert(studySessions)
      .values({ userId: userA, subjectId: topicX.subjectId, topicId: topicX.id, questionCount: 10, correct: 8, wrong: 2, blank: 0 })
      .returning({ id: studySessions.id });
    const v0 = (await versionOf(userA, topicX.id))!;
    await db.update(studySessions).set({ correct: 9, wrong: 1 }).where(eq(studySessions.id, session.id));
    expect(await versionOf(userA, topicX.id)).toBe(v0 + 1);
  });

  it("study_sessions — A/X → B/X (owner değişir): A/X VE B/X ikisi de +1", async () => {
    if (!dbAvailable) return skipMessage("owner-change — study_sessions owner change");
    const [session] = await db
      .insert(studySessions)
      .values({ userId: userA, subjectId: topicX.subjectId, topicId: topicX.id, questionCount: 10, correct: 8, wrong: 2, blank: 0 })
      .returning({ id: studySessions.id });
    const vAX0 = (await versionOf(userA, topicX.id))!;
    await db.update(studySessions).set({ userId: userB }).where(eq(studySessions.id, session.id));
    expect(await versionOf(userA, topicX.id)).toBe(vAX0 + 1);
    expect(await versionOf(userB, topicX.id)).toBe(1); // B/X ilk kez yaratıldı.
    await db.delete(studySessions).where(eq(studySessions.id, session.id));
  });

  it("study_sessions — A/X → A/Y (topic değişir): A/X VE A/Y ikisi de +1", async () => {
    if (!dbAvailable) return skipMessage("owner-change — study_sessions topic change");
    const [session] = await db
      .insert(studySessions)
      .values({ userId: userA, subjectId: topicX.subjectId, topicId: topicX.id, questionCount: 10, correct: 8, wrong: 2, blank: 0 })
      .returning({ id: studySessions.id });
    const vAX0 = (await versionOf(userA, topicX.id))!;
    await db.update(studySessions).set({ topicId: topicY.id }).where(eq(studySessions.id, session.id));
    expect(await versionOf(userA, topicX.id)).toBe(vAX0 + 1);
    expect(await versionOf(userA, topicY.id)).toBe(1);
  });

  it("study_sessions — A/X → B/Y (owner VE topic değişir): A/X VE B/Y ikisi de +1", async () => {
    if (!dbAvailable) return skipMessage("owner-change — study_sessions both change");
    const [session] = await db
      .insert(studySessions)
      .values({ userId: userA, subjectId: topicX.subjectId, topicId: topicX.id, questionCount: 10, correct: 8, wrong: 2, blank: 0 })
      .returning({ id: studySessions.id });
    const vAX0 = (await versionOf(userA, topicX.id))!;
    await db.update(studySessions).set({ userId: userB, topicId: topicY.id }).where(eq(studySessions.id, session.id));
    expect(await versionOf(userA, topicX.id)).toBe(vAX0 + 1);
    expect(await versionOf(userB, topicY.id)).toBe(1);
    await db.delete(studySessions).where(eq(studySessions.id, session.id));
  });

  it("sr_items(konu) — aynı (user,topic) UPDATE: yalnız TEK increment; owner/topic değişimi bağımsız invalidate eder", async () => {
    if (!dbAvailable) return skipMessage("owner-change — sr_items same/owner/topic");
    const [item] = await db
      .insert(srItems)
      .values({ userId: userA, refType: "konu", topicId: topicX.id, currentStep: 1, nextReviewDate: "2033-01-01", status: "aktif" })
      .returning({ id: srItems.id });
    const vAX0 = (await versionOf(userA, topicX.id))!;
    await db.update(srItems).set({ nextReviewDate: "2033-02-01" }).where(eq(srItems.id, item.id));
    expect(await versionOf(userA, topicX.id)).toBe(vAX0 + 1); // aynı çift — tek artış.

    const vAX1 = (await versionOf(userA, topicX.id))!;
    await db.update(srItems).set({ userId: userB }).where(eq(srItems.id, item.id));
    expect(await versionOf(userA, topicX.id)).toBe(vAX1 + 1);
    expect(await versionOf(userB, topicX.id)).toBe(1);
    await db.delete(srItems).where(eq(srItems.id, item.id));
  });

  it("sr_items — konu→yanlis: yalnız OLD (konu) invalidate edilir; yanlis→konu: yalnız NEW invalidate edilir", async () => {
    if (!dbAvailable) return skipMessage("owner-change — sr_items ref_type transitions");
    // 'yanlis' hedefi için gerçek bir wrong_answers satırı gerekir (XOR check + composite FK).
    const [wrongAnswer] = await db
      .insert(wrongAnswers)
      .values({ userId: userA, subjectId: topicX.subjectId, topicId: topicX.id, mistakeReason: "dikkat_hatasi", correctReasoning: "x" })
      .returning({ id: wrongAnswers.id });
    // `trg_wa_create_sr` otomatik bir 'yanlis' sr_item açtı — onu kullan.
    const [autoItem] = await db.select({ id: srItems.id }).from(srItems).where(eq(srItems.wrongAnswerId, wrongAnswer.id));

    // konu→yanlis: önce KENDİ konu sr_item'ımızı kuralım, sonra onu 'yanlis'e çevirelim.
    const [konuItem] = await db
      .insert(srItems)
      .values({ userId: userA, refType: "konu", topicId: topicY.id, currentStep: 1, nextReviewDate: "2033-01-01", status: "aktif" })
      .returning({ id: srItems.id });
    const vY0 = (await versionOf(userA, topicY.id))!;
    // Aynı wrong_answer'a taşınamaz (unique) — yeni bir wrong_answer kur.
    const [wrongAnswer2] = await db
      .insert(wrongAnswers)
      .values({ userId: userA, subjectId: topicX.subjectId, topicId: topicX.id, mistakeReason: "dikkat_hatasi", correctReasoning: "y" })
      .returning({ id: wrongAnswers.id });
    await db.delete(srItems).where(eq(srItems.wrongAnswerId, wrongAnswer2.id)); // trigger'ın açtığı otomatik satırı boşalt.
    await db.update(srItems).set({ refType: "yanlis", topicId: null, wrongAnswerId: wrongAnswer2.id }).where(eq(srItems.id, konuItem.id));
    expect(await versionOf(userA, topicY.id)).toBe(vY0 + 1); // yalnız OLD (Y) invalidate edildi.

    // yanlis→konu: mevcut otomatik 'yanlis' item'ı (autoItem) 'konu'ya çevir.
    const vX0 = (await versionOf(userA, topicX.id)) ?? 0;
    await db.update(srItems).set({ refType: "konu", topicId: topicX.id, wrongAnswerId: null }).where(eq(srItems.id, autoItem.id));
    expect(await versionOf(userA, topicX.id)).toBe(vX0 + 1); // yalnız NEW (X) invalidate edildi.
  });
});

/**
 * P1-G Exit Gate #2 — `stepSrDebtBuffer` concurrency. PLANNER-CUTOVER-CLOSE-A:
 * the buffer-day task write is Planner-owned; concurrent safety now rests on the
 * Planner `appendTask({ dedupeByTitle: true })` contract (unique-per-day
 * (type,title)) instead of a Core xact advisory lock.
 */
describe("stepSrDebtBuffer — eşzamanlı refreshUserState tek blok üretir (Planner dedupe)", () => {
  let userId: string;
  let h: CronHarness;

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

  it("5 eşzamanlı refreshUserState — Planner buffer gününde tam olarak 1 'Tekrar Temizleme Bloğu'", async () => {
    if (!dbAvailable) return skipMessage("SR debt — 5 concurrent workers");

    await db.insert(settings).values({ userId, targetNetTotal: "90.00", targetNets: {}, srDebtThreshold: 0 });
    const [{ today }] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
    const bufferDate = new Date(`${today}T00:00:00Z`);
    bufferDate.setUTCDate(bufferDate.getUTCDate() + 5);
    const bufferDateStr = bufferDate.toISOString().slice(0, 10);

    await h.clearPlannerUser(userId);
    await h.seedPlannerProgram(userId, [
      { date: today, dayNumber: 1, phase: "temel" },
      { date: bufferDateStr, dayNumber: 2, phase: "temel", isBuffer: true },
    ]);

    const [topic] = await pickTopicFixtures(1);
    const overdueDate = new Date(`${today}T00:00:00Z`);
    overdueDate.setUTCDate(overdueDate.getUTCDate() - 1);
    await db.insert(srItems).values({
      userId,
      refType: "konu",
      topicId: topic.id,
      currentStep: 1,
      nextReviewDate: overdueDate.toISOString().slice(0, 10),
      status: "aktif",
    });

    const results = await Promise.all(Array.from({ length: 5 }, () => refreshUserState(userId)));
    expect(results.every((r) => r.ok)).toBe(true);

    const range1 = await plannerServiceClient.systemGetRangeTasks(userId, bufferDateStr, bufferDateStr);
    expect(range1.filter((t) => t.title === "Tekrar Temizleme Bloğu")).toHaveLength(1);

    await refreshUserState(userId);
    const range2 = await plannerServiceClient.systemGetRangeTasks(userId, bufferDateStr, bufferDateStr);
    expect(range2.filter((t) => t.title === "Tekrar Temizleme Bloğu")).toHaveLength(1);

    await db.delete(srItems).where(eq(srItems.userId, userId));
    await db.delete(settings).where(eq(settings.userId, userId));
    await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
    await h.clearPlannerUser(userId);
  }, 30_000);
});
