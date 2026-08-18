import { eq, sql } from "drizzle-orm";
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
export const importSchema = z.object({
  version: z.number().optional(),
  settings: z.array(z.record(z.string(), z.unknown())),
  subjects: z.array(z.record(z.string(), z.unknown())).optional(),
  topics: z.array(z.record(z.string(), z.unknown())).optional(),
  userTopicProgress: z.array(z.record(z.string(), z.unknown())).optional(),
  programDays: z.array(z.record(z.string(), z.unknown())),
  tasks: z.array(z.record(z.string(), z.unknown())),
  studySessions: z.array(z.record(z.string(), z.unknown())),
  exams: z.array(z.record(z.string(), z.unknown())),
  examSubjectResults: z.array(z.record(z.string(), z.unknown())),
  examTopicResults: z.array(z.record(z.string(), z.unknown())),
  wrongAnswers: z.array(z.record(z.string(), z.unknown())),
  srItems: z.array(z.record(z.string(), z.unknown())),
  srReviews: z.array(z.record(z.string(), z.unknown())),
  insights: z.array(z.record(z.string(), z.unknown())),
  dailyMetrics: z.array(z.record(z.string(), z.unknown())),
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

    for (const original of data.tasks) {
      if (original.carriedFromTaskId) {
        await tx
          .update(tasks)
          .set({ carriedFromTaskId: original.carriedFromTaskId as string })
          .where(eq(tasks.id, original.id as string));
      }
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
    const importedWrongAnswerIds = data.wrongAnswers.map((r) => r.id as string);
    for (const waId of importedWrongAnswerIds) {
      await tx.delete(srItems).where(eq(srItems.wrongAnswerId, waId));
    }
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
    const importedTopicIds = userTopicProgressRows.map((r) => r.topicId as string);
    for (const topicId of importedTopicIds) {
      await tx.delete(srItems).where(eq(srItems.topicId, topicId));
    }
  }

  if (data.srItems.length > 0) await tx.insert(srItems).values(withOwner(data.srItems));

  if (data.srReviews.length > 0) {
    await tx.insert(srReviews).values(withOwner(data.srReviews));
    // `trg_wa_resolve` (Bölüm 11.3) her sr_reviews INSERT'inde ilgili
    // "yanlis" kaydının `consecutive_correct`/`status`unu yeniden hesaplar.
    // Orijinal sıralama/yarış koşulları tam olarak yeniden üretilemeyeceğinden
    // (bkz. export sorgusundaki `orderBy(reviewedAt)`), dışa aktarılan kesin
    // değerler burada otoriter olarak geri yazılır (sadakat garantisi).
    for (const wa of data.wrongAnswers) {
      await tx
        .update(wrongAnswers)
        .set({
          status: wa.status as "acik" | "cozuldu",
          consecutiveCorrect: wa.consecutiveCorrect as number,
        })
        .where(eq(wrongAnswers.id, wa.id as string));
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
  const affectedDates = [...new Set(data.studySessions.map((s) => s.date as string))].sort();
  for (const date of affectedDates) {
    await resnapshotDay(tx, userId, date, resnapshotHooks);
  }
}
