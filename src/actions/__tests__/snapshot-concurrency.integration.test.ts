import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { dailyMetrics, programDays, srItems, studySessions, userTopicProgress } from "@/db/schema/legacy";
import { resnapshotDay } from "@/application/daily-metrics";
import { legacyResnapshotInputProvider } from "@/application/legacy-resnapshot-inputs";
import { createStudySessionCore, deleteStudySessionCore, updateStudySessionCore } from "@/application/study-sessions";
import { exportDataJsonCore } from "@/application/data-export";
import { importDataJsonCore } from "@/application/data-import";
import { createTestAuthUser, deleteTestAuthUser, pickTopicFixtures, skipMessage, tryConnect, type TopicFixture } from "@/db/__tests__/test-db";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";

/**
 * P1-G Exit Gate #2 — snapshot advisory-lock deterministic race matrix.
 * Desen: worker A `resnapshotDay`'in `afterLock` hook'unda D'nin kilidini
 * TUTARKEN kontrollü olarak durur — bir `Promise` ile TAM deterministik,
 * yalnız testin explicit `release()` çağrısıyla serbest bırakılır. Worker B
 * (gerçek `createStudySessionCore`/`updateStudySessionCore`/
 * `deleteStudySessionCore`/import) A duruyorken başlatılır. B'nin kendi
 * mutasyonu (tek INSERT/UPDATE/DELETE statement'ı) A'nın kilidine ulaşana
 * kadar geçen adım kısa ve hızlı olduğundan, B'yi başlattıktan sonra KISA
 * bir bekleme (300ms — B'nin kendi ilk statement'ını bitirip kilit
 * beklemesine geçmesi için yeterli, `Promise.all`'un aksine KASITLI ve
 * gerekçeli) sonra A serbest bırakılır. Asıl correctness kanıtı timing'e
 * değil, NİHAİ sonucun (her iki worker de bittikten sonra) ham kaynakla
 * birebir eşit olmasına dayanır — `resnapshotDay` HER ZAMAN sıfırdan
 * yeniden türeten saf bir fonksiyon olduğundan, kilit sayesinde hangi
 * sırayla biterse bitsin sonuç kanıtlanabilir şekilde doğrudur.
 */
let dbAvailable = false;

function controlledRelease() {
  let release!: () => void;
  const signal = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { signal, release };
}

async function raceAgainstPausedResnapshot(
  userId: string,
  date: string,
  bOperation: () => Promise<unknown>,
): Promise<void> {
  const { signal, release } = controlledRelease();
  const aPromise = withRlsDb(userId, (tx) => resnapshotDay(tx, userId, date, legacyResnapshotInputProvider(tx), { afterLock: () => signal }));
  const bPromise = bOperation();
  await new Promise((r) => setTimeout(r, 300));
  release();
  await Promise.all([aPromise, bPromise]);
}

describe("resnapshotDay — deterministic race matrix (gerçek write path'lere karşı)", () => {
  let userId: string;
  let topic: TopicFixture;
  let today: string;
  let h: CronHarness;
  const D = "2034-01-01";

  beforeAll(async () => {
    dbAvailable = (await tryConnect()) !== null;
    if (!dbAvailable) return;
    h = await startCronHarness();
    userId = await createTestAuthUser();
    [topic] = await pickTopicFixtures(1);
    const [row] = await db.execute<{ today: string }>(sql`select app_today()::text as today`);
    today = row.today;
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await deleteTestAuthUser(userId).catch(() => {});
    await h.close();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    await db.delete(studySessions).where(eq(studySessions.userId, userId));
    await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, userId));
    await db.delete(programDays).where(and(eq(programDays.userId, userId), eq(programDays.date, D)));
    await db.delete(programDays).where(and(eq(programDays.userId, userId), eq(programDays.date, today)));
    await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, userId));
  });

  it("A — resnapshot vs CREATE: final daily_metrics ham kaynakla (eski + YENİ session) birebir eşit", async () => {
    if (!dbAvailable) return skipMessage("snapshot race — vs CREATE");
    // NOT: `createStudySessionCore` HER ZAMAN `app_today()` DB kolon
    // default'una yazar, keyfi bir tarih parametresi kabul etmez — bu yüzden
    // bu test D (sabit gelecek-tarih fixture'ı) yerine `beforeAll`'da canlı
    // `app_today()`'den okunan `today`'i kullanır (diğer testlerdeki B/C bu
    // kısıtlamaya tabi DEĞİL çünkü var olan bir session id'si üzerinden
    // update/delete yapıyorlar, tarihe bağımlı değiller).
    await db.insert(programDays).values({ userId, date: today, dayNumber: 1, phase: "temel" });
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: today, questionCount: 10, correct: 8, wrong: 2, blank: 0 });

    await raceAgainstPausedResnapshot(userId, today, () =>
      withRlsDb(userId, (tx) =>
        createStudySessionCore(tx, userId, { subjectId: topic.subjectId, topicId: topic.id, questionCount: 5, correct: 5, wrong: 0, blank: 0 }),
      ),
    );

    const [metric] = await db.select().from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, today)));
    expect(metric.totalQuestions).toBe(15); // 10 (eski) + 5 (yeni, B tarafından eklendi).
    expect(metric.totalCorrect).toBe(13);
  }, 30_000);

  it("B — resnapshot vs UPDATE: final daily_metrics GÜNCELLENMİŞ session değerini yansıtır", async () => {
    if (!dbAvailable) return skipMessage("snapshot race — vs UPDATE");
    await db.insert(programDays).values({ userId, date: D, dayNumber: 1, phase: "temel" });
    const [session] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D, questionCount: 10, correct: 5, wrong: 5, blank: 0 })
      .returning({ id: studySessions.id });

    await raceAgainstPausedResnapshot(userId, D, () =>
      withRlsDb(userId, (tx) =>
        updateStudySessionCore(tx, userId, { id: session.id, subjectId: topic.subjectId, topicId: topic.id, questionCount: 10, correct: 10, wrong: 0, blank: 0 }),
      ),
    );

    const [metric] = await db.select().from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, D)));
    expect(metric.totalCorrect).toBe(10); // 5 DEĞİL — B'nin düzeltmesi (10) yansımalı.
    expect(metric.totalWrong).toBe(0);
  }, 30_000);

  it("C — resnapshot vs DELETE (closed/geçmiş gün): final daily_metrics SİLİNEN session'ı içermez", async () => {
    if (!dbAvailable) return skipMessage("snapshot race — vs DELETE");
    await db.insert(programDays).values({ userId, date: D, dayNumber: 1, phase: "temel" });
    await db.insert(studySessions).values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D, questionCount: 10, correct: 8, wrong: 2, blank: 0 });
    const [deleteMe] = await db
      .insert(studySessions)
      .values({ userId, subjectId: topic.subjectId, topicId: topic.id, date: D, questionCount: 5, correct: 5, wrong: 0, blank: 0 })
      .returning({ id: studySessions.id });
    // Günü "kapanmış" (closed_at NOT NULL) işaretle — closed_at snapshot correctness'i BOZMAMALI (bkz. final rapor).
    await db.update(programDays).set({ closedAt: new Date() }).where(and(eq(programDays.userId, userId), eq(programDays.date, D)));

    await raceAgainstPausedResnapshot(userId, D, () => withRlsDb(userId, (tx) => deleteStudySessionCore(tx, userId, deleteMe.id)));

    const [metric] = await db.select().from(dailyMetrics).where(and(eq(dailyMetrics.userId, userId), eq(dailyMetrics.date, D)));
    expect(metric.totalQuestions).toBe(10); // yalnız kalan (silinmeyen) session.
    expect(metric.totalCorrect).toBe(8);
  }, 30_000);

  it("D — DATA IMPORT (DAILY-METRICS-NONCRON-CUTOVER-A): export canonically re-derives daily metrics (stale Core garbage ignored) + import writes ZERO Core daily_metrics + study_sessions/sr_items restore + isCompleted/mastery sadakati + mastery_input_version REGRESYONU YOK + bystander etkilenmez", async () => {
    if (!dbAvailable) return skipMessage("snapshot race — vs DATA IMPORT");
    // DAILY-METRICS-NONCRON-CUTOVER-A: `importDataJsonCore` no longer writes
    // Core `daily_metrics` at all (non-cron `daily_metrics` writes are ZERO).
    // The "stale Core value must not survive" guarantee this test originally
    // proved now holds at EXPORT time instead: `exportDataJsonCore` derives
    // the legacy `dailyMetrics` backup slice from the canonical Planner API +
    // Progress API state (`computeDailyMetricsSnapshot`), never from the Core
    // `daily_metrics` row — so a deliberately wrong/stale Core row (inserted
    // below) must NOT leak into the exported value.
    const sourceUserId = await createTestAuthUser();
    const targetUserId = await createTestAuthUser();
    const bystanderUserId = await createTestAuthUser();
    try {
      // Bystander — import'tan TAMAMEN bağımsız, kendi verisiyle önceden
      // var olan üçüncü bir kullanıcı; aynı tarih/konu kullanır (id'ler
      // her zaman rastgele üretildiğinden çakışma riski yok) ama import
      // ASLA bu kullanıcıya dokunmamalı.
      await db.insert(programDays).values({ userId: bystanderUserId, date: D, dayNumber: 1, phase: "temel" });
      await db.insert(studySessions).values({ userId: bystanderUserId, subjectId: topic.subjectId, topicId: topic.id, date: D, questionCount: 7, correct: 7, wrong: 0, blank: 0 });
      await withRlsDb(bystanderUserId, (tx) => resnapshotDay(tx, bystanderUserId, D, legacyResnapshotInputProvider(tx)));

      await db.insert(programDays).values({ userId: sourceUserId, date: D, dayNumber: 1, phase: "temel" });
      await db.insert(studySessions).values({ userId: sourceUserId, subjectId: topic.subjectId, topicId: topic.id, date: D, questionCount: 20, correct: 15, wrong: 5, blank: 0 });
      // Yukarıdaki INSERT `trg_ss_invalidate_mastery_insert` ile (source,topic)
      // için otomatik bir dirty stub `user_topic_progress` satırı açtı — şimdi
      // gerçek bir tamamlama sinyaliyle güncelle (bu da `trg_topic_create_sr`
      // ile bir "konu" sr_items satırı açar).
      await db
        .insert(userTopicProgress)
        .values({ userId: sourceUserId, topicId: topic.id, isCompleted: true, masteryScore: 80, masteryComponents: { accuracy: 0.8 } })
        .onConflictDoUpdate({
          target: [userTopicProgress.userId, userTopicProgress.topicId],
          set: { isCompleted: true, masteryScore: 80, masteryComponents: { accuracy: 0.8 } },
        });
      // BİLEREK YANLIŞ/stale `mastery_input_version` — export'un taşıyacağı
      // "eski" (düşük) değer; import sırasında hedefin KENDİ trigger'ının
      // (studySessions insert'i) ürettiği versiyonun ÜZERİNE YAZILMAMALI.
      await db
        .update(userTopicProgress)
        .set({ masteryInputVersion: 0 })
        .where(and(eq(userTopicProgress.userId, sourceUserId), eq(userTopicProgress.topicId, topic.id)));
      // BİLEREK YANLIŞ/stale bir Core dailyMetrics satırı — export'un ham
      // Core değerini DEĞİL, Planner/Progress API'den türetilmiş canonical
      // değeri (20/15) üretmesi gerektiğini kanıtlamak için.
      await db.insert(dailyMetrics).values({ userId: sourceUserId, date: D, perSubject: {}, streak: 1, totalQuestions: 9999, totalCorrect: 9999 });

      const exported = await withRlsDb(sourceUserId, (tx) =>
        exportDataJsonCore(tx, sourceUserId, h.token(sourceUserId)),
      );
      // Stale Core `daily_metrics` (9999) hiçbir zaman export'a sızmaz —
      // canonical türetilmiş değer (20/15) döner.
      const exportedMetric = exported.dailyMetrics.find((r) => r.date === D);
      expect(exportedMetric?.totalQuestions).toBe(20);
      expect(exportedMetric?.totalCorrect).toBe(15);
      const exportedProgress = exported.userTopicProgress.find((r) => r.topicId === topic.id);
      expect(exportedProgress?.masteryInputVersion).toBe(0); // stale değer gerçekten export'a taşındı.
      expect(exportedProgress?.isCompleted).toBe(true);
      expect(exportedProgress?.masteryScore).toBe(80);
      expect(exported.srItems).toHaveLength(1);
      expect(exported.srItems[0]?.refType).toBe("konu");

      // Kaynağı sil: gerçek "restore to fresh project" senaryosunda kaynak ve
      // hedef ASLA aynı veritabanında eşzamanlı var olmaz. Import orijinal
      // `id` değerlerini sadakatle korur — kaynak silinmeden import edilirse
      // (dokunulan HER tabloda: program_days/study_sessions/
      // user_topic_progress/sr_items) primary-key çakışması yaşanır. Bu ürün
      // bug'ı DEĞİL, `data-export-import.integration.test.ts`'in kendi
      // `deleteAllForUser` helper'ında zaten belgelenen bir ön-koşuldur.
      await db.delete(srItems).where(eq(srItems.userId, sourceUserId));
      await db.delete(studySessions).where(eq(studySessions.userId, sourceUserId));
      await db.delete(programDays).where(eq(programDays.userId, sourceUserId));
      await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, sourceUserId));
      await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, sourceUserId));

      await withRlsDb(targetUserId, (tx) => importDataJsonCore(tx, targetUserId, exported, h.token(targetUserId)));

      // 1) DAILY-METRICS-NONCRON-CUTOVER-A — import writes ZERO Core daily_metrics.
      const targetMetrics = await db.select().from(dailyMetrics).where(and(eq(dailyMetrics.userId, targetUserId), eq(dailyMetrics.date, D)));
      expect(targetMetrics).toHaveLength(0);

      // 2) study_sessions restore edildi.
      const targetSessions = await db.select().from(studySessions).where(eq(studySessions.userId, targetUserId));
      expect(targetSessions).toHaveLength(1);
      expect(targetSessions[0]?.questionCount).toBe(20);

      // 3) sr_items restore edildi — unique(user_id,topic_id) where ref_type=
      // 'konu' and status='aktif' ÇAKIŞMASI OLMADAN (import zaten throw
      // etmedi; burada satırın gerçekten var olduğu ayrıca doğrulanıyor).
      const targetSrItems = await db.select().from(srItems).where(eq(srItems.userId, targetUserId));
      expect(targetSrItems).toHaveLength(1);
      expect(targetSrItems[0]?.refType).toBe("konu");
      expect(targetSrItems[0]?.topicId).toBe(topic.id);

      // 4) isCompleted / masteryScore / masteryComponents sözleşmesi korundu.
      const [targetProgress] = await db
        .select()
        .from(userTopicProgress)
        .where(and(eq(userTopicProgress.userId, targetUserId), eq(userTopicProgress.topicId, topic.id)));
      expect(targetProgress.isCompleted).toBe(true);
      expect(targetProgress.masteryScore).toBe(80);
      expect(targetProgress.masteryComponents).toEqual({ accuracy: 0.8 });

      // 5) mastery_input_version REGRESYONU YOK — hedefin KENDİ trigger'ı
      // (studySessions insert'i, `userTopicProgress` upsert'inden ÖNCE) bu
      // satırı zaten oluşturmuştu (versiyon >= 1); sonraki upsert'in SET
      // listesi `masteryInputVersion`'ı içermediğinden export'un taşıdığı
      // stale 0 değeri bunun ÜZERİNE YAZILMADI.
      expect(targetProgress.masteryInputVersion).toBeGreaterThanOrEqual(1);

      // 6) bystander tamamen izole kaldı — import başka bir kullanıcının
      // verisine hiçbir şekilde dokunmamalı.
      const bystanderSessions = await db.select().from(studySessions).where(eq(studySessions.userId, bystanderUserId));
      expect(bystanderSessions).toHaveLength(1);
      expect(bystanderSessions[0]?.questionCount).toBe(7);
      const [bystanderMetric] = await db.select().from(dailyMetrics).where(and(eq(dailyMetrics.userId, bystanderUserId), eq(dailyMetrics.date, D)));
      expect(bystanderMetric.totalQuestions).toBe(7);
      expect(bystanderMetric.totalCorrect).toBe(7);

      await db.delete(srItems).where(eq(srItems.userId, targetUserId));
      await db.delete(studySessions).where(eq(studySessions.userId, targetUserId));
      await db.delete(programDays).where(eq(programDays.userId, targetUserId));
      await db.delete(userTopicProgress).where(eq(userTopicProgress.userId, targetUserId));
      await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, targetUserId));
      await db.delete(studySessions).where(eq(studySessions.userId, bystanderUserId));
      await db.delete(programDays).where(eq(programDays.userId, bystanderUserId));
      await db.delete(dailyMetrics).where(eq(dailyMetrics.userId, bystanderUserId));
    } finally {
      await deleteTestAuthUser(sourceUserId).catch(() => {});
      await deleteTestAuthUser(targetUserId).catch(() => {});
      await deleteTestAuthUser(bystanderUserId).catch(() => {});
    }
  }, 30_000);
});
