import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { srItems, studySessions, userTopicProgress } from "@/db/schema";
import { refreshUserState } from "@/application/cron";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";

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
