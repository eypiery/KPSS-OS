import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type SubjectMeta = { id: string; name: string; color: string };

export type ExamNetTrendPoint = { examId: string; date: string; subjectId: string; net: number };
export type DailyVolumeRow = { date: string; [subjectId: string]: string | number };
export type SubjectAccuracyComparison = {
  subjectId: string;
  last14Pct: number | null;
  previous14Pct: number | null;
};
export type HeatmapDay = { date: string; questionCount: number };
export type MistakeReasonSlice = { reason: string; count: number };
export type WeightComplianceBar = {
  subjectId: string;
  targetSharePct: number | null;
  actualSharePct: number | null;
};

export type IstatistikData = {
  subjects: SubjectMeta[];
  examNetTrend: ExamNetTrendPoint[];
  dailyVolume: DailyVolumeRow[];
  accuracyComparison: SubjectAccuracyComparison[];
  heatmap: HeatmapDay[];
  mistakeReasons: MistakeReasonSlice[];
  weightCompliance: WeightComplianceBar[];
};

const EMPTY: IstatistikData = {
  subjects: [],
  examNetTrend: [],
  dailyVolume: [],
  accuracyComparison: [],
  heatmap: [],
  mistakeReasons: [],
  weightCompliance: [],
};

/**
 * Bölüm 6.11/15.6 — İstatistik: 6 grafiğin ham verisi. Tüm sorgular
 * salt-okunur; hiçbir hesaplama burada "iş kuralı" değildir — yalnızca
 * zaten var olan formüllerin (ağırlık uyumu = `dersler/data.ts`/R7 ile
 * birebir aynı sorgu; son14/önceki14 = `dersler/data.ts`teki `accuracyLast14`
 * penceresinin ikiye genişletilmiş hâli) tekrar okunmasıdır.
 *
 * Zaman pencereleri Mimaride sayısal olarak sabitlenmemiş iki grafik için
 * (günlük hacim, ısı takvimi) **programın başlangıcından bugüne kadarki tam
 * aralık** kullanılır — Bölüm 6.3'teki "82 günlük ısı haritası" emsaliyle
 * tutarlı, yeni bir sayı icat etmez. `program_days` tarih omurgası olarak
 * kullanılır ki boş günler de (sıfır aktivite) görünür kalsın.
 */
export async function getIstatistikData(): Promise<IstatistikData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    // 9 sorgu birbirinden bağımsız (yalnızca `userId`ye dayanır) — tek
    // transaction'da art arda çalıştırmak yerine her biri kendi `withRlsDb`
    // transaction'ında paralel çalıştırılır (Bölüm 23.2 performans notu).
    const [
      subjects,
      examNetTrend,
      dailyVolumeRaw,
      accuracyLast14,
      accuracyPrevious14,
      heatmapRaw,
      mistakeReasons,
      cumulativeTarget,
      actualTotals,
    ] = await Promise.all([
      withRlsDb(userId, (tx) =>
        tx.execute<SubjectMeta>(sql`
          select id as "id", name as "name", color as "color"
          from subjects where user_id = ${userId} order by sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<ExamNetTrendPoint>(sql`
          select e.id as "examId", e.date::text as "date", esr.subject_id as "subjectId", esr.net::float as "net"
          from exam_subject_results esr
          join exams e on e.id = esr.exam_id
          where esr.user_id = ${userId}
          order by e.date asc, e.created_at asc
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ date: string; subjectId: string | null; questionCount: number }>(sql`
          select p.date::text as "date", ss.subject_id as "subjectId", sum(ss.question_count)::int as "questionCount"
          from program_days p
          left join study_sessions ss on ss.date = p.date and ss.user_id = ${userId}
          where p.user_id = ${userId} and p.date <= app_today()
          group by p.date, ss.subject_id
          order by p.date asc
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; totalQuestions: number; totalCorrect: number }>(sql`
          select subject_id as "subjectId", coalesce(sum(question_count), 0)::int as "totalQuestions",
                 coalesce(sum(correct), 0)::int as "totalCorrect"
          from study_sessions
          where user_id = ${userId} and date >= app_today() - 14
          group by subject_id
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; totalQuestions: number; totalCorrect: number }>(sql`
          select subject_id as "subjectId", coalesce(sum(question_count), 0)::int as "totalQuestions",
                 coalesce(sum(correct), 0)::int as "totalCorrect"
          from study_sessions
          where user_id = ${userId} and date >= app_today() - 28 and date < app_today() - 14
          group by subject_id
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ date: string; questionCount: number }>(sql`
          select p.date::text as "date", coalesce(sum(ss.question_count), 0)::int as "questionCount"
          from program_days p
          left join study_sessions ss on ss.date = p.date and ss.user_id = ${userId}
          where p.user_id = ${userId} and p.date <= app_today()
          group by p.date
          order by p.date asc
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<MistakeReasonSlice>(sql`
          select mistake_reason as "reason", count(*)::int as "count"
          from wrong_answers where user_id = ${userId} group by mistake_reason
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; target: number }>(sql`
          select t.subject_id as "subjectId", coalesce(sum(t.target_questions), 0)::int as "target"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where t.user_id = ${userId} and t.type = 'soru_cozumu' and p.date <= app_today()
          group by t.subject_id
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; total: number }>(sql`
          select subject_id as "subjectId", coalesce(sum(question_count), 0)::int as "total"
          from study_sessions where user_id = ${userId} group by subject_id
        `),
      ),
    ]);

    const dailyVolumeByDate = new Map<string, DailyVolumeRow>();
    for (const row of dailyVolumeRaw) {
      const existing = dailyVolumeByDate.get(row.date) ?? { date: row.date };
      // LEFT JOIN: aktivitesiz günlerde subjectId null gelir (sıfır soru,
      // hiçbir ders anahtarı eklenmez) — Isı takvimiyle tutarlı şekilde
      // gün yine de tarih omurgasında bir satır olarak kalır.
      if (row.subjectId !== null) {
        existing[row.subjectId] = row.questionCount;
      }
      dailyVolumeByDate.set(row.date, existing);
    }
    const dailyVolume = [...dailyVolumeByDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));

    const last14ById = new Map(accuracyLast14.map((r) => [r.subjectId, r]));
    const previous14ById = new Map(accuracyPrevious14.map((r) => [r.subjectId, r]));
    const accuracyComparison: SubjectAccuracyComparison[] = subjects.map((s) => {
      const last = last14ById.get(s.id);
      const prev = previous14ById.get(s.id);
      return {
        subjectId: s.id,
        last14Pct: last && last.totalQuestions > 0 ? (100 * last.totalCorrect) / last.totalQuestions : null,
        previous14Pct: prev && prev.totalQuestions > 0 ? (100 * prev.totalCorrect) / prev.totalQuestions : null,
      };
    });

    const totalTarget = cumulativeTarget.reduce((sum, r) => sum + r.target, 0);
    const totalActual = actualTotals.reduce((sum, r) => sum + r.total, 0);
    const targetById = new Map(cumulativeTarget.map((r) => [r.subjectId, r.target]));
    const actualById = new Map(actualTotals.map((r) => [r.subjectId, r.total]));
    const weightCompliance: WeightComplianceBar[] = subjects.map((s) => ({
      subjectId: s.id,
      targetSharePct: totalTarget > 0 ? (100 * (targetById.get(s.id) ?? 0)) / totalTarget : null,
      actualSharePct: totalActual > 0 ? (100 * (actualById.get(s.id) ?? 0)) / totalActual : null,
    }));

    return {
      subjects,
      examNetTrend,
      dailyVolume,
      accuracyComparison,
      heatmap: heatmapRaw,
      mistakeReasons,
      weightCompliance,
    };
  } catch {
    return EMPTY;
  }
}
