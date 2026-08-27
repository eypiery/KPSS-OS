import { asc, eq, sql } from "drizzle-orm";
import type { PlannerProgramDayDto, PlannerTaskDto, SettingsBackupDto } from "@kpss/contracts";
import type { RlsTx } from "@/db/rls-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { MAX_IMPORT_TOTAL_ROWS } from "./data-import";
import {
  dailyMetrics,
  examSubjectResults,
  examTopicResults,
  exams,
  insights,
  srItems,
  srReviews,
  studySessions,
  userTopicProgress,
  wrongAnswers,
} from "@/db/schema";

/**
 * Bölüm 6.13/21.2 (RT2-01) — "veri yedekleme: tek tık JSON dışa/içe
 * aktarım (tüm tablolar)". Kullanıcı-tetikli anlık yedek; GitHub Actions
 * nightly `pg_dump`in tamamlayıcısıdır, onun yerine geçmez. `exam_subject_
 * results.net` GENERATED ALWAYS kolon olduğundan dışa aktarıma dahil edilir
 * (okuma amaçlı, tam sadakat) ama içe aktarımda asla INSERT'e verilmez
 * (Postgres generated kolona açık değer yazımını reddeder).
 *
 * P1-B (§13, "Data Export/Import Changes") — `version: 2`: `subjects`/
 * `topics` ARTIK BU ZARFTA YOK. Onlar global katalog oldu (Phase1_
 * Multiuser_Migration_Plan.md §6) — kullanıcının kişisel yedeğinin bir
 * parçası değiller (zaten seed'den var, restore sırasında asla üzerine
 * yazılmamalılar). Yerlerine `userTopicProgress` (tamamlama + hakimiyet,
 * artık kullanıcıya özel) eklendi. Eski (`version` alanı olmayan, v1)
 * export dosyaları hâlâ `importDataJsonCore` tarafından okunabilir (bkz.
 * data-import.ts "legacy" yolu) — geriye dönük uyumluluk kırılmadı.
 *
 * PLANNER-CUTOVER-CLOSE-A — `version: 3`: `programDays` / `tasks` artık
 * Core'dan DEĞİL, Planner servisinin kendi export endpoint'inden okunur.
 * Satır şekli de Planner-canonical: görev dersi/konusu UUID değil
 * `subjectKey`/`topicKey` (@kpss/curriculum) kanonik string anahtarıdır.
 * v1/v2 yedekleri hâlâ okunur (bkz. data-import.ts "legacy curriculum
 * UUID -> canonical key" dönüşümü) — Core UUID'si asla Planner DB'ye yazılmaz.
 */
export type ExportedProgramDay = Omit<PlannerProgramDayDto, "tasks">;

export type ExportedData = {
  version: 3;
  exportedAt: string;
  settings: SettingsBackupDto[];
  userTopicProgress: (typeof userTopicProgress.$inferSelect)[];
  programDays: ExportedProgramDay[];
  tasks: PlannerTaskDto[];
  studySessions: (typeof studySessions.$inferSelect)[];
  exams: (typeof exams.$inferSelect)[];
  examSubjectResults: (typeof examSubjectResults.$inferSelect)[];
  examTopicResults: (typeof examTopicResults.$inferSelect)[];
  wrongAnswers: (typeof wrongAnswers.$inferSelect)[];
  srItems: (typeof srItems.$inferSelect)[];
  srReviews: (typeof srReviews.$inferSelect)[];
  insights: (typeof insights.$inferSelect)[];
  dailyMetrics: (typeof dailyMetrics.$inferSelect)[];
};

/**
 * Red Team Wave 2 — C-14 (EXPORT-01). Senkron dışa aktarım sınırı.
 *
 * Export O(kullanıcının satırları)dır (O(tüm kullanıcılar) DEĞİL), bu yüzden
 * kuyruk/async altyapısı GEREKMEZ — ama 13 tabloyu tamamen belleğe alıp tek
 * bir Server Action yanıtında serialize etmek sınırsız bırakılamaz.
 *
 * Seçilen yaklaşım (A): ÖNCE satır sayıları sayılır, sınır aşılırsa AÇIK bir
 * hatayla reddedilir. `LIMIT`li kısmi export BİLİNÇLİ OLARAK REDDEDİLDİ —
 * sessizce eksik bir "yedek" üretmek, yedeğin tek işlevini (eksiksiz geri
 * yükleme) sessizce yok ederdi. Sözleşme: ya EKSİKSİZ export ya açık ret.
 *
 * Sınır, import'un toplam tavanıyla (`MAX_IMPORT_TOTAL_ROWS`) BİLEREK
 * AYNIDIR — böylece "export edilebilen her şey import edilebilir" round-trip
 * garantisi yapısal olarak korunur. İkisinden biri değişirse diğeri de
 * değişmelidir (bu nedenle tek sabitten türetilir).
 */
export const MAX_EXPORT_TOTAL_ROWS = MAX_IMPORT_TOTAL_ROWS;

export async function exportDataJsonCore(
  tx: RlsTx,
  userId: string,
  /** User JWT — the ONLY Planner transport (never a Core program_days/tasks read). */
  authToken: string,
): Promise<ExportedData> {
  // PLANNER-CUTOVER-CLOSE-A — program_days / tasks come from the Planner
  // service, which owns them. A Planner outage fails the export loudly (no
  // Core fallback, no silent drop of Planner data).
  const plannerExport = await plannerServiceClient.exportProgram(authToken);
  const plannerDays: ExportedProgramDay[] = plannerExport.days.map((d) => ({
    id: d.id,
    userId: d.userId,
    date: d.date,
    dayNumber: d.dayNumber,
    phase: d.phase,
    isBuffer: d.isBuffer,
    isExamDay: d.isExamDay,
    isRestDay: d.isRestDay,
    note: d.note ?? null,
    closedAt: d.closedAt ?? null,
  }));
  const plannerTasks: PlannerTaskDto[] = plannerExport.days.flatMap((d) => d.tasks);
  const settingsBackup = await settingsServiceClient.exportSettings(authToken);

  // C-14 preflight — tek round-trip, yalnızca COUNT (satır gövdesi çekilmez).
  // program_days / tasks artık Planner tarafından sayılır (yukarıda).
  const [counts] = await tx.execute<{ total: number }>(sql`
    select (
      (select count(*) from user_topic_progress where user_id = ${userId}) +
      (select count(*) from study_sessions where user_id = ${userId}) +
      (select count(*) from exams where user_id = ${userId}) +
      (select count(*) from exam_subject_results where user_id = ${userId}) +
      (select count(*) from exam_topic_results where user_id = ${userId}) +
      (select count(*) from wrong_answers where user_id = ${userId}) +
      (select count(*) from sr_items where user_id = ${userId}) +
      (select count(*) from sr_reviews where user_id = ${userId}) +
      (select count(*) from insights where user_id = ${userId}) +
      (select count(*) from daily_metrics where user_id = ${userId})
    )::int as total
  `);
  const total = (counts?.total ?? 0) + (settingsBackup ? 1 : 0) + plannerDays.length + plannerTasks.length;
  if (total > MAX_EXPORT_TOTAL_ROWS) {
    throw new Error(
      `Dışa aktarım çok büyük: ${total} satır, üst sınır ${MAX_EXPORT_TOTAL_ROWS}. Senkron dışa aktarım bu boyutu desteklemiyor.`,
    );
  }

  const [
    userTopicProgressRows,
    studySessionsRows,
    examsRows,
    examSubjectResultsRows,
    examTopicResultsRows,
    wrongAnswersRows,
    srItemsRows,
    srReviewsRows,
    insightsRows,
    dailyMetricsRows,
  ] = await Promise.all([
    tx.select().from(userTopicProgress).where(eq(userTopicProgress.userId, userId)),
    tx.select().from(studySessions).where(eq(studySessions.userId, userId)),
    tx.select().from(exams).where(eq(exams.userId, userId)),
    tx.select().from(examSubjectResults).where(eq(examSubjectResults.userId, userId)),
    tx.select().from(examTopicResults).where(eq(examTopicResults.userId, userId)),
    tx.select().from(wrongAnswers).where(eq(wrongAnswers.userId, userId)),
    tx.select().from(srItems).where(eq(srItems.userId, userId)),
    // İçe aktarımda `trg_wa_resolve`nin doğru sırayla yeniden oynatılabilmesi
    // için kronolojik sıra (Bölüm 11.3) — SQL'de ORDER BY olmadan sıra garanti edilmez.
    tx.select().from(srReviews).where(eq(srReviews.userId, userId)).orderBy(asc(srReviews.reviewedAt)),
    tx.select().from(insights).where(eq(insights.userId, userId)),
    tx.select().from(dailyMetrics).where(eq(dailyMetrics.userId, userId)),
  ]);

  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    settings: settingsBackup ? [settingsBackup] : [],
    userTopicProgress: userTopicProgressRows,
    programDays: plannerDays,
    tasks: plannerTasks,
    studySessions: studySessionsRows,
    exams: examsRows,
    examSubjectResults: examSubjectResultsRows,
    examTopicResults: examTopicResultsRows,
    wrongAnswers: wrongAnswersRows,
    srItems: srItemsRows,
    srReviews: srReviewsRows,
    insights: insightsRows,
    dailyMetrics: dailyMetricsRows,
  };
}
