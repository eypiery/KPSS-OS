import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { RlsTx } from "@/db/rls-client";
import {
  dailyMetrics,
  examSubjectResults,
  examTopicResults,
  exams,
  insights,
  programDays,
  settings,
  srItems,
  srReviews,
  studySessions,
  tasks,
  userTopicProgress,
  wrongAnswers,
} from "@/db/schema";
import type { ExportedData } from "./data-export";
import { resnapshotDay, type ResnapshotDayHooks } from "./daily-metrics";
import { legacyResnapshotInputProvider } from "./legacy-resnapshot-inputs";

/**
 * @deprecated PARTIAL (PLANNER-CUTOVER-A). The one-shot transactional backup
 * restore still writes Core `program_days` / `tasks` directly (documented
 * legacy exception, see cutover report) — this is a user-triggered occasional
 * path, not a routine runtime path. To be closed by PLANNER-EXPORT-IMPORT-CUTOVER.
 */

/**
 * `exportDataJson`'ın ürettiği zarfın gevşek şekil doğrulaması — her alanın
 * bir dizi olması yeterlidir; satır-içi alan doğrulaması DB'nin kendi
 * kısıtlarına (check/FK/unique) bırakılır, tüm import tek transaction'da
 * çalıştığından geçersiz bir satır transaction'ı bütünüyle geri alır.
 *
 * P1-B (§13) — `version`/`userTopicProgress` yeni (v2) alanlardır;
 * `subjects`/`topics` opsiyonel bırakıldı (yalnızca eski v1 export'larda
 * bulunur, `deriveLegacyUserTopicProgress` için okunur) ama ASLA insert
 * edilmez — global kataloğun üzerine hiçbir zaman yazılmaz.
 */
/**
 * Red Team Wave 2 — C-04 (BOUND-01). İçe aktarım dizilerinin üst sınırları.
 *
 * TÜREV TABANI (uydurma değil — canlı/seed ölçümleri, 2026-08-18):
 *   - canonical program (`db/seed/master-program-v3.json`): 82 gün, 399 görev
 *   - canlı sahip hesabı: 82 program günü, 580 görev (devir dahil),
 *     gözlenen en yüksek gün başına görev = 20
 *   - global katalog: 104 konu, 6 ders
 *   - `settings`: `unique(user_id)` → kullanıcı başına TAM 1 satır
 *
 * ÖLÇEKLEME: program ufkuna 10× hareket payı (82 → ~1000 gün ≈ 2,7 yıl)
 * verilir; gün-bazlı tablolar buna gün başına gözlenen en yüksek hacimle
 * çarpılır. Bu değerler gerçekçi bir yedeği ASLA reddetmeyecek kadar
 * yüksek, tek bir transaction'ı patolojik hale getirmeyecek kadar
 * düşüktür. Pratikte ilk bağlayıcı kısıt zaten Next.js Server Action
 * gövde limitidir (varsayılan ~1 MB) — bu sabitler onun ARKASINDAKİ
 * açık, belgelenmiş ikinci savunma hattıdır.
 */
const IMPORT_HORIZON_DAYS = 1_000;
const MAX_TASKS_PER_DAY = 20;

export const MAX_IMPORT_SETTINGS = 1;
export const MAX_IMPORT_PROGRAM_DAYS = IMPORT_HORIZON_DAYS;
/** Katalog bugün 104 konu; `unique(user_id, topic_id)` zaten tekilliği garanti eder — 10× katalog büyüme payı. */
export const MAX_IMPORT_PROGRESS_ROWS = 1_000;
export const MAX_IMPORT_TASKS = IMPORT_HORIZON_DAYS * MAX_TASKS_PER_DAY;
export const MAX_IMPORT_SESSIONS = IMPORT_HORIZON_DAYS * MAX_TASKS_PER_DAY;
export const MAX_IMPORT_WRONG_ANSWERS = IMPORT_HORIZON_DAYS * MAX_TASKS_PER_DAY;
/** ≤ (yanlış başına 1) + (konu başına 1) + tekrar açılan lapse maddeleri. */
export const MAX_IMPORT_SR_ITEMS = 25_000;
/** SR merdiveni 5 basamak (1/3/7/14/30) → 10.000 tam gözden geçirilmiş madde. */
export const MAX_IMPORT_SR_REVIEWS = 50_000;
export const MAX_IMPORT_EXAMS = 1_000;
/** 6 ders × deneme sayısı. */
export const MAX_IMPORT_EXAM_SUBJECT_RESULTS = MAX_IMPORT_EXAMS * 6;
/** Deneme başına gerçekçi konu kırılımı bir avuçtur; 20× hareket payı. */
export const MAX_IMPORT_EXAM_TOPIC_RESULTS = 20_000;
export const MAX_IMPORT_INSIGHTS = 20_000;
/** Gün başına tam 1 snapshot. */
export const MAX_IMPORT_DAILY_METRICS = IMPORT_HORIZON_DAYS;
/**
 * `resnapshotDay` importta SIRAYLA (advisory lock + streak zinciri) çalışan
 * TEK O(n) döngüsüdür — bu yüzden dizi uzunluğundan BAĞIMSIZ olarak ayrıca
 * DISTINCT tarih sayısı üzerinden sınırlanır.
 */
export const MAX_IMPORT_RESNAPSHOT_DATES = IMPORT_HORIZON_DAYS;
/**
 * Toplam satır tavanı — her tablo kendi sınırının altında kalsa bile
 * toplam işin sınırlı olmasını garanti eden tek, kaba guard.
 */
export const MAX_IMPORT_TOTAL_ROWS = 100_000;

const boundedRows = (max: number, label: string) =>
  z
    .array(z.record(z.string(), z.unknown()))
    .max(max, `İçe aktarım çok büyük: ${label} en fazla ${max} satır içerebilir.`);

export const importSchema = z.object({
  version: z.number().optional(),
  settings: boundedRows(MAX_IMPORT_SETTINGS, "ayarlar"),
  subjects: boundedRows(100, "dersler").optional(),
  topics: boundedRows(MAX_IMPORT_PROGRESS_ROWS, "konular").optional(),
  userTopicProgress: boundedRows(MAX_IMPORT_PROGRESS_ROWS, "konu ilerlemesi").optional(),
  programDays: boundedRows(MAX_IMPORT_PROGRAM_DAYS, "program günleri"),
  tasks: boundedRows(MAX_IMPORT_TASKS, "görevler"),
  studySessions: boundedRows(MAX_IMPORT_SESSIONS, "çalışma kayıtları"),
  exams: boundedRows(MAX_IMPORT_EXAMS, "denemeler"),
  examSubjectResults: boundedRows(MAX_IMPORT_EXAM_SUBJECT_RESULTS, "deneme ders sonuçları"),
  examTopicResults: boundedRows(MAX_IMPORT_EXAM_TOPIC_RESULTS, "deneme konu sonuçları"),
  wrongAnswers: boundedRows(MAX_IMPORT_WRONG_ANSWERS, "yanlışlar"),
  srItems: boundedRows(MAX_IMPORT_SR_ITEMS, "tekrar maddeleri"),
  srReviews: boundedRows(MAX_IMPORT_SR_REVIEWS, "tekrar kayıtları"),
  insights: boundedRows(MAX_IMPORT_INSIGHTS, "içgörüler"),
  dailyMetrics: boundedRows(MAX_IMPORT_DAILY_METRICS, "günlük metrikler"),
});

/**
 * İçe aktarım girdisi hem yeni (v2, `version`+`userTopicProgress` zorunlu)
 * hem eski (v1, ikisi de hiç yok, `subjects`/`topics` var) şekli kabul
 * eder — `ExportedData`nın kendisinden FARKLI bir tip: export her zaman
 * v2 üretir (zorunlu alanlar), import ikisini de okuyabilmelidir.
 */
export type LegacyExportedData = Omit<ExportedData, "version" | "userTopicProgress"> & {
  version?: number;
  userTopicProgress?: Record<string, unknown>[];
  subjects?: Record<string, unknown>[];
  topics?: Record<string, unknown>[];
};

/**
 * Eski (v1) export'larda `topics` satırları kullanıcının kendi tamamlama/
 * hakimiyet verisini taşıyordu (`isCompleted`, `masteryScore`,
 * `masteryComponents`) — global katalog satırının kendisiyle karışık. Konu
 * ID'leri migration boyunca KORUNDUĞUNDAN (Phase1_Multiuser_Migration_
 * Plan.md §3 "Global Identity Stability") bu eski `id` alanı hâlâ geçerli
 * bir global `topics.id`dir; yalnızca gerçek sinyal taşıyan satırlar
 * (lazy-create felsefesiyle tutarlı şekilde) `user_topic_progress`'e
 * dönüştürülür.
 */
function deriveLegacyUserTopicProgress(
  legacyTopics: Record<string, unknown>[],
  userId: string,
): Record<string, unknown>[] {
  return legacyTopics
    .filter((t) => Boolean(t.isCompleted) || Number(t.masteryScore ?? 0) > 0 || t.masteryComponents != null)
    .map((t) => ({
      userId,
      topicId: t.id as string,
      isCompleted: Boolean(t.isCompleted),
      masteryScore: Number(t.masteryScore ?? 0),
      masteryComponents: t.masteryComponents ?? null,
    }));
}

/**
 * Bölüm 6.13/21.2 (RT2-01) — JSON içe aktarım. Kullanıcı onaylı güvenlik
 * kararı: yalnızca **tamamen boş** bir hesaba izin verilir; mevcut gerçek
 * çalışma verisi üzerine asla yazılmaz veya silinmez.
 *
 * P1-B: "boşluk" kontrolü artık `subjects`/`topics`'i İÇERMEZ — onlar
 * global katalogdur, her zaman dolu olması beklenir. `userTopicProgress`
 * kontrole eklendi.
 *
 * FK-güvenli ekleme sırası: settings → program_days → tasks (öz-referans
 * iki geçişte) → study_sessions → exams → exam_subject_results (generated
 * `net` hariç) → exam_topic_results → wrong_answers (→ trg_wa_create_sr
 * temizliği) → user_topic_progress (→ trg_topic_create_sr temizliği) →
 * sr_items (otoriter, tam set) → sr_reviews (→ trg_wa_resolve ile
 * wrong_answers'ı otoriter değerlere geri yazar) → insights → daily_metrics.
 */
async function isAccountEmpty(tx: RlsTx, userId: string): Promise<boolean> {
  const checks = await Promise.all([
    tx.select({ id: settings.id }).from(settings).where(eq(settings.userId, userId)).limit(1),
    tx.select({ id: userTopicProgress.id }).from(userTopicProgress).where(eq(userTopicProgress.userId, userId)).limit(1),
    tx.select({ id: programDays.id }).from(programDays).where(eq(programDays.userId, userId)).limit(1),
    tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.userId, userId)).limit(1),
    tx.select({ id: studySessions.id }).from(studySessions).where(eq(studySessions.userId, userId)).limit(1),
    tx.select({ id: exams.id }).from(exams).where(eq(exams.userId, userId)).limit(1),
    tx
      .select({ id: examSubjectResults.id })
      .from(examSubjectResults)
      .where(eq(examSubjectResults.userId, userId))
      .limit(1),
    tx
      .select({ id: examTopicResults.id })
      .from(examTopicResults)
      .where(eq(examTopicResults.userId, userId))
      .limit(1),
    tx.select({ id: wrongAnswers.id }).from(wrongAnswers).where(eq(wrongAnswers.userId, userId)).limit(1),
    tx.select({ id: srItems.id }).from(srItems).where(eq(srItems.userId, userId)).limit(1),
    tx.select({ id: srReviews.id }).from(srReviews).where(eq(srReviews.userId, userId)).limit(1),
    tx.select({ id: insights.id }).from(insights).where(eq(insights.userId, userId)).limit(1),
    tx.select({ id: dailyMetrics.id }).from(dailyMetrics).where(eq(dailyMetrics.userId, userId)).limit(1),
  ]);
  return checks.every((rows) => rows.length === 0);
}

export async function importDataJsonCore(
  tx: RlsTx,
  userId: string,
  data: LegacyExportedData,
  /** Yalnızca testler için — diğer `resnapshotDay` çağıranlarıyla AYNI enjeksiyon deseni. Production'da hiç geçilmez. */
  resnapshotHooks?: ResnapshotDayHooks,
): Promise<void> {
  // C-04 (BOUND-01) — toplam iş tavanı. Her dizi kendi `.max()`ının altında
  // olsa bile toplamın sınırlı kalmasını garanti eder. Şema doğrulaması
  // adapter'da (`actions/data-import.ts`) çalışır; burası çekirdeğin KENDİ
  // savunmasıdır — çekirdek ileride başka bir çağıran tarafından
  // (şemadan geçmeden) kullanılsa bile sınırlar korunur.
  const totalRows =
    data.settings.length +
    (data.userTopicProgress?.length ?? 0) +
    (data.topics?.length ?? 0) +
    data.programDays.length +
    data.tasks.length +
    data.studySessions.length +
    data.exams.length +
    data.examSubjectResults.length +
    data.examTopicResults.length +
    data.wrongAnswers.length +
    data.srItems.length +
    data.srReviews.length +
    data.insights.length +
    data.dailyMetrics.length;
  if (totalRows > MAX_IMPORT_TOTAL_ROWS) {
    throw new Error(
      `İçe aktarım çok büyük: toplam ${totalRows} satır, üst sınır ${MAX_IMPORT_TOTAL_ROWS}. Senkron içe aktarım bu boyutu desteklemiyor.`,
    );
  }

  // `resnapshotDay` importta SIRAYLA çalışan tek O(n) döngüsüdür (aşağıya
  // bkz.) — dizi uzunluğundan bağımsız olarak DISTINCT tarih sayısıyla
  // sınırlanır.
  const affectedDates = [...new Set(data.studySessions.map((s) => s.date as string))].sort();
  if (affectedDates.length > MAX_IMPORT_RESNAPSHOT_DATES) {
    throw new Error(
      `İçe aktarım çok büyük: ${affectedDates.length} farklı çalışma günü, üst sınır ${MAX_IMPORT_RESNAPSHOT_DATES}.`,
    );
  }

  const empty = await isAccountEmpty(tx, userId);
  if (!empty) {
    throw new Error(
      "İçe aktarım yalnızca tamamen boş bir hesapta yapılabilir; mevcut veri korunmak üzere reddedildi.",
    );
  }

  const withOwner = <T extends Record<string, unknown>>(rows: T[]) =>
    rows.map((r) => ({ ...r, userId }));

  if (data.settings.length > 0) await tx.insert(settings).values(withOwner(data.settings));
  if (data.programDays.length > 0) await tx.insert(programDays).values(withOwner(data.programDays));

  if (data.tasks.length > 0) {
    // Öz-referans (carried_from_task_id) — önce null ile ekle, sonra
    // ikinci geçişte gerçek değerleri yaz (ekleme sırasına bağımlı kalmaz).
    const tasksWithoutSelfRef = withOwner(data.tasks).map((t) => ({ ...t, carriedFromTaskId: null }));
    await tx.insert(tasks).values(tasksWithoutSelfRef);

    // C-04: eskiden görev BAŞINA bir UPDATE round-trip'i vardı ve WHERE
    // yalnızca `tasks.id` ile eşleşiyordu (sahiplik SADECE RLS'e bırakılmıştı).
    // Artık tek bir batch statement + AÇIK `user_id` predikatı.
    const carried = data.tasks.filter((t) => t.carriedFromTaskId);
    if (carried.length > 0) {
      const pairs = sql.join(
        carried.map((t) => sql`(${t.id as string}::uuid, ${t.carriedFromTaskId as string}::uuid)`),
        sql`, `,
      );
      await tx.execute(sql`
        update tasks as t
        set carried_from_task_id = v.carried
        from (values ${pairs}) as v(id, carried)
        where t.id = v.id and t.user_id = ${userId}
      `);
    }
  }

  if (data.studySessions.length > 0) await tx.insert(studySessions).values(withOwner(data.studySessions));
  if (data.exams.length > 0) await tx.insert(exams).values(withOwner(data.exams));

  if (data.examSubjectResults.length > 0) {
    // `net` GENERATED ALWAYS kolonudur — INSERT'e asla verilmez (Bölüm 10.11).
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- `net` bilinçli olarak atılıyor
    const rows = withOwner(data.examSubjectResults).map(({ net, ...rest }) => rest);
    await tx.insert(examSubjectResults).values(rows);
  }

  if (data.examTopicResults.length > 0)
    await tx.insert(examTopicResults).values(withOwner(data.examTopicResults));

  if (data.wrongAnswers.length > 0) {
    await tx.insert(wrongAnswers).values(withOwner(data.wrongAnswers));
    // `trg_wa_create_sr` (Bölüm 11.3) az önceki INSERT'te her yanlış için
    // otomatik TAZE bir "yanlis" sr_items satırı açtı. Bunlar, birazdan
    // eklenecek gerçek dışa-aktarılmış sr_items ile `unique(wrong_answer_
    // id)` kısıtında çakışır; sadakat için önce silinir.
    // C-04: eskiden yanlış BAŞINA bir DELETE round-trip'i vardı ve WHERE
    // yalnızca `wrong_answer_id` ile eşleşiyordu. Artık tek batch DELETE +
    // AÇIK `user_id` predikatı.
    const importedWrongAnswerIds = data.wrongAnswers.map((r) => r.id as string);
    await tx
      .delete(srItems)
      .where(and(eq(srItems.userId, userId), inArray(srItems.wrongAnswerId, importedWrongAnswerIds)));
  }

  // P1-B: user_topic_progress — v2'de doğrudan, v1 (legacy) export'ta
  // `topics`'ten türetilir. INSERT, `trg_topic_create_sr`i tetikleyip
  // (is_completed=true satırlar için) TAZE bir "konu" sr_items satırı
  // açabilir — wrong_answers ile birebir aynı çakışma deseni: birazdan
  // eklenecek gerçek dışa-aktarılmış sr_items ile `unique(user_id, topic_
  // id) where ref_type='konu' and status='aktif'` kısıtında çakışmaması
  // için önce temizlenir.
  //
  // P1-G Exit Gate #2 — YUKARIDAKİ `studySessions`/`srItems` insert'leri
  // artık (0028'in invalidation trigger'ları sayesinde) BU noktaya
  // gelmeden önce aynı (user, topic) için zaten bir `user_topic_progress`
  // stub satırı (dirty, `mastery_calculated_at=NULL`) yaratmış olabilir —
  // düz `.insert()` bu durumda `unique(user_id, topic_id)` ihlaliyle
  // patlar. Dışa aktarılan (otoriter) değerler bu stub'ın ÜZERİNE yazılır
  // (`mastery_input_version`'a DOKUNULMAZ — trigger'ın bıraktığı değer
  // korunur, import bir "input mutasyonu" değildir).
  const userTopicProgressRows =
    data.userTopicProgress && data.userTopicProgress.length > 0
      ? withOwner(data.userTopicProgress)
      : data.topics
        ? deriveLegacyUserTopicProgress(data.topics, userId)
        : [];

  if (userTopicProgressRows.length > 0) {
    await tx
      .insert(userTopicProgress)
      .values(userTopicProgressRows as (typeof userTopicProgress.$inferInsert)[])
      .onConflictDoUpdate({
        target: [userTopicProgress.userId, userTopicProgress.topicId],
        set: {
          isCompleted: sql`excluded.is_completed`,
          masteryScore: sql`excluded.mastery_score`,
          masteryComponents: sql`excluded.mastery_components`,
          masteryCalculatedAt: sql`excluded.mastery_calculated_at`,
        },
      });
    // C-04 — EN KRİTİK sahiplik düzeltmesi. `topic_id` GLOBAL katalog
    // kimliğidir (tüm kullanıcılarda ortaktır), bu yüzden tek başına ASLA
    // yeterli bir predikat değildir: `user_id` olmadan bu DELETE, elevated
    // (service-role) bir executor altında o konuya ait TÜM kullanıcıların
    // sr_items satırlarını silerdi. Eskiden bunu yalnızca RLS engelliyordu.
    // Artık uygulama katmanı da açıkça kısıtlar + tek batch DELETE.
    const importedTopicIds = userTopicProgressRows.map((r) => r.topicId as string);
    await tx
      .delete(srItems)
      .where(and(eq(srItems.userId, userId), inArray(srItems.topicId, importedTopicIds)));
  }

  if (data.srItems.length > 0) await tx.insert(srItems).values(withOwner(data.srItems));

  if (data.srReviews.length > 0) {
    await tx.insert(srReviews).values(withOwner(data.srReviews));
    // `trg_wa_resolve` (Bölüm 11.3) her sr_reviews INSERT'inde ilgili
    // "yanlis" kaydının `consecutive_correct`/`status`unu yeniden hesaplar.
    // Orijinal sıralama/yarış koşulları tam olarak yeniden üretilemeyeceğinden
    // (bkz. export sorgusundaki `orderBy(reviewedAt)`), dışa aktarılan kesin
    // değerler burada otoriter olarak geri yazılır (sadakat garantisi).
    // C-04: eskiden yanlış BAŞINA bir UPDATE round-trip'i vardı ve WHERE
    // yalnızca `wrong_answers.id` ile eşleşiyordu. Artık tek batch statement +
    // AÇIK `user_id` predikatı.
    if (data.wrongAnswers.length > 0) {
      const rows = sql.join(
        data.wrongAnswers.map(
          (wa) =>
            sql`(${wa.id as string}::uuid, ${wa.status as string}::wa_status, ${wa.consecutiveCorrect as number}::smallint)`,
        ),
        sql`, `,
      );
      await tx.execute(sql`
        update wrong_answers as w
        set status = v.status, consecutive_correct = v.consecutive_correct
        from (values ${rows}) as v(id, status, consecutive_correct)
        where w.id = v.id and w.user_id = ${userId}
      `);
    }
  }

  if (data.insights.length > 0) await tx.insert(insights).values(withOwner(data.insights));
  if (data.dailyMetrics.length > 0) await tx.insert(dailyMetrics).values(withOwner(data.dailyMetrics));

  // P1-G Exit Gate #2 — yukarıdaki ham `dailyMetrics` INSERT'i dışa
  // aktarılan değerleri OLDUĞU GİBİ geri yazar (sadakat) ama bu değerler
  // `resnapshotDay`'in canonical türetme mantığından GEÇMEMİŞTİR (final
  // rapor "Import Snapshot Compatibility") — bu turda `study_sessions`'ın
  // TEK diğer doğrudan yazarı (create/update/delete dışında). Şimdi, TÜM
  // ilgili tablolar (özellikle `study_sessions`/`tasks`) zaten aynı
  // transaction içinde yazıldıktan SONRA, içe aktarılan her study_sessions
  // tarihi için `resnapshotDay` çağrılır — bu tarihlerdeki `dailyMetrics`
  // değerini ham import'un ÜZERİNE, güncel canonical türetmeyle YENİDEN
  // yazar (aynı `ON CONFLICT DO UPDATE`). Yalnızca `dailyMetrics`'te olup
  // hiç `study_sessions`'ı olmayan tarihler (ör. sıfır-aktiviteli dinlenme
  // günü snapshot'ı) ham import değerinde KALIR — re-derive edilecek kaynak
  // veri yok, sadakat korunur. Artan sırada işlenir (advisory-lock sırasını
  // deterministik tutar, `streak` zincirinin bir önceki günün TAZE
  // türetilmiş değerini doğru okumasını sağlar).
  // `affectedDates` fonksiyonun BAŞINDA hesaplanır (C-04 sınır kontrolü
  // orada yapılır) — burada yeniden türetilmez.
  for (const date of affectedDates) {
    await resnapshotDay(tx, userId, date, legacyResnapshotInputProvider(tx), resnapshotHooks);
  }
}
