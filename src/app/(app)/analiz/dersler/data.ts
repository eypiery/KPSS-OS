import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type DersCard = {
  id: string;
  name: string;
  color: string;
  totalTopics: number;
  completedTopics: number;
  totalQuestions: number;
  accuracyOverall: number | null;
  accuracyLast14: number | null;
  openWrongCount: number;
  weakTopics: string[];
  strongTopics: string[];
  last5ExamNets: number[];
  dailyVolume: number[];
  weightTargetSharePct: number | null;
  weightActualSharePct: number | null;
};

/**
 * Bölüm 6.4, RT2-08 — Dersler: 6 ders sağlık kartı. Tüm oranlar/paylar
 * sunum-katmanı aritmetiğidir (Dashboard'daki `ratio()` emsali); yeni bir
 * domain formülü icat edilmez. Ağırlık uyumu, çıplak sınav ağırlığına değil
 * **kümülatif plan hedefine** (`tasks.target_questions`, bugüne kadar) göre
 * ölçülür — v3 programını sabote etmemek için (Bölüm 3.1/6.4).
 *
 * Aşağıdaki 9 sorgu birbirinden tamamen bağımsız (hiçbiri diğerinin
 * sonucuna dayanmıyor, birleştirme yalnızca JS tarafında yapılıyor) — ayrı
 * paralel `withRlsDb` transaction'larında çalışır (ölçüldü: bağımsız
 * sorguları tek transaction'da sıralı çalıştırmak kat kat yavaş; Bölüm 23.2).
 */
export async function getDerslerData(): Promise<DersCard[]> {
  const userId = await getOwnerUserId();
  if (!userId) return [];

  try {
    const [
      subjects,
      topicCounts,
      accuracyOverall,
      accuracyLast14,
      openWrong,
      topicMastery,
      examNets,
      dailyVolumeRows,
      cumulativeTarget,
    ] = await Promise.all([
      withRlsDb(userId, (tx) =>
        tx.execute<{ id: string; name: string; color: string }>(sql`
          select id as "id", name as "name", color as "color" from subjects
          order by sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; total: number; completed: number }>(sql`
          select t.subject_id as "subjectId", count(*)::int as "total",
                 count(*) filter (where coalesce(utp.is_completed, false))::int as "completed"
          from topics t
          left join user_topic_progress utp on utp.topic_id = t.id and utp.user_id = ${userId}
          group by t.subject_id
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; totalQuestions: number; totalCorrect: number }>(sql`
          select subject_id as "subjectId", coalesce(sum(question_count), 0)::int as "totalQuestions",
                 coalesce(sum(correct), 0)::int as "totalCorrect"
          from study_sessions where user_id = ${userId} group by subject_id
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
        tx.execute<{ subjectId: string; count: number }>(sql`
          select subject_id as "subjectId", count(*)::int as "count"
          from wrong_answers where user_id = ${userId} and status = 'acik' group by subject_id
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; name: string; masteryScore: number }>(sql`
          select t.subject_id as "subjectId", t.name as "name",
                 coalesce(utp.mastery_score, 0) as "masteryScore"
          from topics t
          left join user_topic_progress utp on utp.topic_id = t.id and utp.user_id = ${userId}
          order by coalesce(utp.mastery_score, 0) asc
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; net: number }>(sql`
          select esr.subject_id as "subjectId", esr.net::float as "net"
          from exam_subject_results esr
          join exams e on e.id = esr.exam_id
          where esr.user_id = ${userId}
          order by e.date desc, e.created_at desc
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; date: string; count: number }>(sql`
          select subject_id as "subjectId", date::text as "date", sum(question_count)::int as "count"
          from study_sessions
          where user_id = ${userId} and date >= app_today() - 14
          group by subject_id, date
          order by date asc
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
    ]);

    const targetBySubject = new Map(cumulativeTarget.map((r) => [r.subjectId, r.target]));
    const actualBySubject = new Map(accuracyOverall.map((r) => [r.subjectId, r.totalQuestions]));
    const totalTarget = cumulativeTarget.reduce((sum, r) => sum + r.target, 0);
    const totalActual = accuracyOverall.reduce((sum, r) => sum + r.totalQuestions, 0);

    return subjects.map((s): DersCard => {
        const topicCount = topicCounts.find((r) => r.subjectId === s.id);
        const overall = accuracyOverall.find((r) => r.subjectId === s.id);
        const last14 = accuracyLast14.find((r) => r.subjectId === s.id);
        const wrongCount = openWrong.find((r) => r.subjectId === s.id)?.count ?? 0;
        const subjectTopics = topicMastery.filter((r) => r.subjectId === s.id);
        const subjectExamNets = examNets.filter((r) => r.subjectId === s.id).slice(0, 5).reverse();
        const subjectDailyVolume = dailyVolumeRows.filter((r) => r.subjectId === s.id).map((r) => r.count);

        const target = targetBySubject.get(s.id) ?? 0;
        const actual = actualBySubject.get(s.id) ?? 0;

        return {
          id: s.id,
          name: s.name,
          color: s.color,
          totalTopics: topicCount?.total ?? 0,
          completedTopics: topicCount?.completed ?? 0,
          totalQuestions: overall?.totalQuestions ?? 0,
          accuracyOverall:
            overall && overall.totalQuestions > 0 ? (100 * overall.totalCorrect) / overall.totalQuestions : null,
          accuracyLast14:
            last14 && last14.totalQuestions > 0 ? (100 * last14.totalCorrect) / last14.totalQuestions : null,
          openWrongCount: wrongCount,
          weakTopics: subjectTopics.filter((t) => t.masteryScore < 40).map((t) => t.name),
          strongTopics: subjectTopics.filter((t) => t.masteryScore > 70).map((t) => t.name),
          last5ExamNets: subjectExamNets.map((r) => r.net),
          dailyVolume: subjectDailyVolume,
          weightTargetSharePct: totalTarget > 0 ? (100 * target) / totalTarget : null,
          weightActualSharePct: totalActual > 0 ? (100 * actual) / totalActual : null,
        };
      });
  } catch {
    return [];
  }
}
