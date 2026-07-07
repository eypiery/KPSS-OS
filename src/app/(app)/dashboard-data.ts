import "server-only";
import { sql } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { getTekrarlarData } from "./tekrarlar/data";

async function getOwnerUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export type DashboardTask = {
  id: string;
  title: string;
  type: string;
  status: string;
};

export type AtRiskTopic = { id: string; label: string };

export type WeekSummary = {
  tasksCompleted: number;
  tasksTotal: number;
  tasksCarried: number;
  questionsActual: number;
  questionsTarget: number;
  reviewsDone: number;
  reviewsDue: number;
};

export type ActiveInsight = {
  id: string;
  title: string;
  body: string;
  severity: "bilgi" | "uyari" | "kritik";
};

export type DashboardData = {
  todayTasks: DashboardTask[];
  reviewQueueCount: number;
  atRiskTopics: AtRiskTopic[];
  weekSummary: WeekSummary | null;
  disciplineScore: number | null;
  streak: number | null;
  activeInsight: ActiveInsight | null;
};

const EMPTY: DashboardData = {
  todayTasks: [],
  reviewQueueCount: 0,
  atRiskTopics: [],
  weekSummary: null,
  disciplineScore: null,
  streak: null,
  activeInsight: null,
};

/**
 * Bölüm 22 yaşam döngüsü — "Dashboard şeridi yalnızca en yüksek şiddetli
 * aktif içgörüyü gösterir": kritik > uyari > bilgi, eşitlikte en yeni.
 * Üst çubuk rozeti (`app-shell.tsx`) ve Dashboard şeridi (`page.tsx`) aynı
 * sorguyu ayrı ayrı çağırır (layout ile page farklı RSC ağaçlarıdır — S1'in
 * `getExamDaysLeft` deseniyle tutarlı).
 */
export async function getActiveInsight(): Promise<ActiveInsight | null> {
  const userId = await getOwnerUserId();
  if (!userId) return null;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [row] = await tx.execute<ActiveInsight>(sql`
        select id as "id", title as "title", body as "body", severity::text as "severity"
        from insights
        where user_id = ${userId} and status = 'aktif'
        order by
          case severity when 'kritik' then 3 when 'uyari' then 2 else 1 end desc,
          created_at desc
        limit 1
      `);
      return row ?? null;
    });
  } catch {
    return null;
  }
}

/**
 * Bölüm 6.1/15.1 — Dashboard: yalnızca Nightly Cron'un ürettiği (S2-C)
 * `daily_metrics`/`topics.mastery_score` ve mevcut `tasks`/`sr_items`
 * tablolarından okuma. Hiçbir domain fonksiyonu (mastery.ts/sr.ts/
 * discipline.ts/report.ts/insight-rules.ts) çağrılmaz — Dashboard salt
 * sunum katmanıdır.
 */
export async function getDashboardData(): Promise<DashboardData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    const [core, tekrarlar, activeInsight] = await Promise.all([
      withRlsDb(userId, async (tx) => {
        const todayTasks = await tx.execute<DashboardTask>(sql`
          select t.id as "id", t.title as "title", t.type::text as "type", t.status::text as "status"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where p.user_id = ${userId} and p.date = app_today()
          order by t.sort_order
        `);

        const overdue = await tx.execute<AtRiskTopic>(sql`
          select
            si.id as "id",
            coalesce(s.name || ' · ' || t.name, wa.correct_reasoning, 'Tekrar maddesi') as "label"
          from sr_items si
          left join topics t on t.id = si.topic_id
          left join subjects s on s.id = t.subject_id
          left join wrong_answers wa on wa.id = si.wrong_answer_id
          where si.user_id = ${userId} and si.status = 'aktif' and si.next_review_date < app_today()
          order by si.next_review_date asc
          limit 3
        `);

        const lowMastery =
          overdue.length >= 3
            ? []
            : await tx.execute<AtRiskTopic>(sql`
                select tp.id as "id", s.name || ' · ' || tp.name as "label"
                from topics tp
                join subjects s on s.id = tp.subject_id
                where tp.user_id = ${userId} and tp.mastery_score < 40
                order by tp.mastery_score asc
                limit ${3 - overdue.length}
              `);

        const [weekTotals] = await tx.execute<{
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
          where user_id = ${userId} and date >= app_today() - 7 and date < app_today()
        `);

        const [weekTarget] = await tx.execute<{ questionsTarget: number }>(sql`
          select coalesce(sum(t.target_questions), 0)::int as "questionsTarget"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where t.user_id = ${userId} and t.type = 'soru_cozumu'
            and p.date >= app_today() - 7 and p.date < app_today()
        `);

        const [latestMetric] = await tx.execute<{ disciplineScore: number | null; streak: number }>(sql`
          select discipline_score as "disciplineScore", streak as "streak"
          from daily_metrics
          where user_id = ${userId}
          order by date desc
          limit 1
        `);

        return { todayTasks, atRiskTopics: [...overdue, ...lowMastery], weekTotals, weekTarget, latestMetric };
      }),
      getTekrarlarData(),
      getActiveInsight(),
    ]);

    const hasWeekData =
      core.weekTotals.tasksTotal > 0 ||
      core.weekTarget.questionsTarget > 0 ||
      core.weekTotals.reviewsDue > 0;

    return {
      todayTasks: core.todayTasks,
      reviewQueueCount: tekrarlar.totalDue,
      atRiskTopics: core.atRiskTopics,
      weekSummary: hasWeekData
        ? {
            tasksCompleted: core.weekTotals.tasksCompleted,
            tasksTotal: core.weekTotals.tasksTotal,
            tasksCarried: core.weekTotals.tasksCarried,
            questionsActual: core.weekTotals.questionsActual,
            questionsTarget: core.weekTarget.questionsTarget,
            reviewsDone: core.weekTotals.reviewsDone,
            reviewsDue: core.weekTotals.reviewsDue,
          }
        : null,
      disciplineScore: core.latestMetric?.disciplineScore ?? null,
      streak: core.latestMetric?.streak ?? null,
      activeInsight,
    };
  } catch {
    return EMPTY;
  }
}
