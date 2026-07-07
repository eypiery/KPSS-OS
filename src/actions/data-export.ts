"use server";

import { asc, eq } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb, type RlsTx } from "@/db/rls-client";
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
  subjects,
  tasks,
  topics,
  wrongAnswers,
} from "@/db/schema";
import type { ActionResult } from "./study-sessions";

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user.id;
}

/**
 * Bölüm 6.13/21.2 (RT2-01) — "veri yedekleme: tek tık JSON dışa/içe
 * aktarım (tüm tablolar)". Kullanıcı-tetikli anlık yedek; GitHub Actions
 * nightly `pg_dump`in tamamlayıcısıdır, onun yerine geçmez. `exam_subject_
 * results.net` GENERATED ALWAYS kolon olduğundan dışa aktarıma dahil edilir
 * (okuma amaçlı, tam sadakat) ama içe aktarımda asla INSERT'e verilmez
 * (Postgres generated kolona açık değer yazımını reddeder).
 */
export type ExportedData = {
  exportedAt: string;
  settings: (typeof settings.$inferSelect)[];
  subjects: (typeof subjects.$inferSelect)[];
  topics: (typeof topics.$inferSelect)[];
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
    subjectsRows,
    topicsRows,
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
    tx.select().from(subjects).where(eq(subjects.userId, userId)),
    tx.select().from(topics).where(eq(topics.userId, userId)),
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
    exportedAt: new Date().toISOString(),
    settings: settingsRows,
    subjects: subjectsRows,
    topics: topicsRows,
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

export async function exportDataJson(): Promise<ActionResult<ExportedData>> {
  try {
    const userId = await getAuthenticatedUserId();
    const data = await withRlsDb(userId, (tx) => exportDataJsonCore(tx, userId));
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Dışa aktarım başarısız." };
  }
}
