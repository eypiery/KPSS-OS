import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { getIsoWeekDateRange } from "@/domain/report";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type WeekKpis = {
  tasksCompleted: number;
  tasksTotal: number;
  tasksCarried: number;
  questionsActual: number;
  questionsTarget: number;
  reviewsDone: number;
  reviewsDue: number;
};

export type SubjectProgress = { subjectId: string; subjectName: string; questionCount: number; accuracyPct: number | null };
export type TopicMasteryItem = { id: string; name: string; subjectName: string; masteryScore: number };
export type NextWeekTask = { id: string; title: string; date: string };
export type FocusInsight = { id: string; title: string; severity: string };

export type HaftalikRaporData = {
  isoHafta: string;
  startDate: string;
  endDate: string;
  kpis: WeekKpis | null;
  subjectProgress: SubjectProgress[];
  bestTopics: TopicMasteryItem[];
  worstTopics: TopicMasteryItem[];
  wrongOpened: number;
  wrongResolved: number;
  nextWeekTasks: NextWeekTask[];
  focusInsights: FocusInsight[];
};

/**
 * Bölüm 6.12 — Haftalık rapor: `daily_metrics` + `exams` üzerinden okuma
 * anında hesaplanır (RT2-16, ayrı tablo yok). KPI formülü Dashboard'ın
 * "Hafta Özeti" (`dashboard-data.ts`) ile birebir aynıdır — yalnızca
 * pencere "son 7 gün" yerine seçilen ISO haftanın Pazartesi–Pazar
 * aralığıdır (`getIsoWeekDateRange`, Bölüm 22'nin `getIsoWeekString`inin
 * tersi). "Odak önerileri" o hafta üretilmiş aktif/pasif tüm `insights`
 * kayıtlarıdır (Insight Engine'in kendisi, yeni bir formül değil).
 */
export async function getHaftalikRaporData(isoHafta: string): Promise<HaftalikRaporData> {
  const userId = await getOwnerUserId();
  const { startDate, endDate } = getIsoWeekDateRange(isoHafta);
  if (!userId) {
    return { isoHafta, startDate, endDate, kpis: null, subjectProgress: [], bestTopics: [], worstTopics: [], wrongOpened: 0, wrongResolved: 0, nextWeekTasks: [], focusInsights: [] };
  }

  try {
    const nextWeekStart = new Date(`${endDate}T00:00:00Z`);
    nextWeekStart.setUTCDate(nextWeekStart.getUTCDate() + 1);
    const nextWeekEnd = new Date(nextWeekStart);
    nextWeekEnd.setUTCDate(nextWeekStart.getUTCDate() + 6);
    const nextWeekStartStr = nextWeekStart.toISOString().slice(0, 10);
    const nextWeekEndStr = nextWeekEnd.toISOString().slice(0, 10);

    // 8 sorgu birbirinden bağımsız — her biri kendi `withRlsDb`
    // transaction'ında paralel çalıştırılır (Bölüm 23.2 performans notu).
    const [
      [weekTotals],
      [weekTarget],
      subjectProgress,
      bestTopics,
      worstTopics,
      [wrongCounts],
      nextWeekTasks,
      focusInsights,
    ] = await Promise.all([
      withRlsDb(userId, (tx) =>
        tx.execute<{
          tasksCompleted: number;
          tasksTotal: number;
          tasksCarried: number;
          questionsActual: number;
          reviewsDone: number;
          reviewsDue: number;
        }>(sql`
          select
            coalesce(sum(tasks_completed), 0)::int as "tasksCompleted",
            coalesce(sum(tasks_total), 0)::int as "tasksTotal",
            coalesce(sum(tasks_carried), 0)::int as "tasksCarried",
            coalesce(sum(total_questions), 0)::int as "questionsActual",
            coalesce(sum(reviews_done), 0)::int as "reviewsDone",
            coalesce(sum(reviews_due), 0)::int as "reviewsDue"
          from daily_metrics
          where user_id = ${userId} and date >= ${startDate} and date <= ${endDate}
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ questionsTarget: number }>(sql`
          select coalesce(sum(t.target_questions), 0)::int as "questionsTarget"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where t.user_id = ${userId} and t.type = 'soru_cozumu'
            and p.date >= ${startDate} and p.date <= ${endDate}
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<SubjectProgress>(sql`
          select s.id as "subjectId", s.name as "subjectName",
                 coalesce(sum(ss.question_count), 0)::int as "questionCount",
                 case when coalesce(sum(ss.question_count), 0) > 0
                   then (100.0 * sum(ss.correct) / sum(ss.question_count))
                   else null end::float as "accuracyPct"
          from subjects s
          left join study_sessions ss on ss.subject_id = s.id and ss.user_id = ${userId}
            and ss.date >= ${startDate} and ss.date <= ${endDate}
          group by s.id, s.name, s.sort_order
          order by s.sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<TopicMasteryItem>(sql`
          select tp.id as "id", tp.name as "name", s.name as "subjectName",
                 coalesce(utp.mastery_score, 0) as "masteryScore"
          from topics tp
          join subjects s on s.id = tp.subject_id
          left join user_topic_progress utp on utp.topic_id = tp.id and utp.user_id = ${userId}
          order by coalesce(utp.mastery_score, 0) desc limit 3
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<TopicMasteryItem>(sql`
          select tp.id as "id", tp.name as "name", s.name as "subjectName",
                 coalesce(utp.mastery_score, 0) as "masteryScore"
          from topics tp
          join subjects s on s.id = tp.subject_id
          left join user_topic_progress utp on utp.topic_id = tp.id and utp.user_id = ${userId}
          order by coalesce(utp.mastery_score, 0) asc limit 3
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ opened: number; resolved: number }>(sql`
          select
            count(*) filter (where created_at::date >= ${startDate} and created_at::date <= ${endDate})::int as "opened",
            count(*) filter (where status = 'cozuldu' and updated_at::date >= ${startDate} and updated_at::date <= ${endDate})::int as "resolved"
          from wrong_answers where user_id = ${userId}
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<NextWeekTask>(sql`
          select t.id as "id", t.title as "title", p.date::text as "date"
          from tasks t join program_days p on p.id = t.program_day_id
          where t.user_id = ${userId}
            and p.date >= ${nextWeekStartStr} and p.date <= ${nextWeekEndStr}
          order by p.date asc, t.sort_order asc
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<FocusInsight>(sql`
          select id as "id", title as "title", severity::text as "severity"
          from insights
          where user_id = ${userId} and created_at::date >= ${startDate} and created_at::date <= ${endDate}
          order by case severity when 'kritik' then 3 when 'uyari' then 2 else 1 end desc, created_at desc
        `),
      ),
    ]);

    const hasData = weekTotals.tasksTotal > 0 || weekTarget.questionsTarget > 0 || weekTotals.reviewsDue > 0;
    const kpis: WeekKpis | null = hasData
      ? {
          tasksCompleted: weekTotals.tasksCompleted,
          tasksTotal: weekTotals.tasksTotal,
          tasksCarried: weekTotals.tasksCarried,
          questionsActual: weekTotals.questionsActual,
          questionsTarget: weekTarget.questionsTarget,
          reviewsDone: weekTotals.reviewsDone,
          reviewsDue: weekTotals.reviewsDue,
        }
      : null;

    return {
      isoHafta,
      startDate,
      endDate,
      kpis,
      subjectProgress,
      bestTopics,
      worstTopics,
      wrongOpened: wrongCounts?.opened ?? 0,
      wrongResolved: wrongCounts?.resolved ?? 0,
      nextWeekTasks,
      focusInsights,
    };
  } catch {
    return { isoHafta, startDate, endDate, kpis: null, subjectProgress: [], bestTopics: [], worstTopics: [], wrongOpened: 0, wrongResolved: 0, nextWeekTasks: [], focusInsights: [] };
  }
}
