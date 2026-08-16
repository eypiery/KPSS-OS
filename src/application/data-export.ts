import { asc, eq } from "drizzle-orm";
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
 */
export type ExportedData = {
  version: 2;
  exportedAt: string;
  settings: (typeof settings.$inferSelect)[];
  userTopicProgress: (typeof userTopicProgress.$inferSelect)[];
  programDays: (typeof programDays.$inferSelect)[];
  tasks: (typeof tasks.$inferSelect)[];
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

export async function exportDataJsonCore(tx: RlsTx, userId: string): Promise<ExportedData> {
  const [
    settingsRows,
    userTopicProgressRows,
    programDaysRows,
    tasksRows,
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
    tx.select().from(settings).where(eq(settings.userId, userId)),
    tx.select().from(userTopicProgress).where(eq(userTopicProgress.userId, userId)),
    tx.select().from(programDays).where(eq(programDays.userId, userId)),
    tx.select().from(tasks).where(eq(tasks.userId, userId)),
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
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: settingsRows,
    userTopicProgress: userTopicProgressRows,
    programDays: programDaysRows,
    tasks: tasksRows,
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
