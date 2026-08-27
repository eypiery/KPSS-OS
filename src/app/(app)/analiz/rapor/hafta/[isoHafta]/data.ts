import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { getIsoWeekDateRange } from "@/domain/report";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";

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
 * ANALYTICS-CUTOVER-CLOSE-A: Haftalık rapor learning metrics routed strictly through Analytics API.
 * Uses verified JWT for actor identity; zero direct ProgressServiceClient imports.
 */
export async function getHaftalikRaporData(isoHafta: string): Promise<HaftalikRaporData> {
  const userId = await getOwnerUserId();
  const { startDate, endDate } = getIsoWeekDateRange(isoHafta);
  if (!userId) {
    return { isoHafta, startDate, endDate, kpis: null, subjectProgress: [], bestTopics: [], worstTopics: [], wrongOpened: 0, wrongResolved: 0, nextWeekTasks: [], focusInsights: [] };
  }

  try {
    const token = await getAuthenticatedUserToken();

    const nextWeekStart = new Date(`${endDate}T00:00:00Z`);
    nextWeekStart.setUTCDate(nextWeekStart.getUTCDate() + 1);
    const nextWeekEnd = new Date(nextWeekStart);
    nextWeekEnd.setUTCDate(nextWeekStart.getUTCDate() + 6);
    const nextWeekStartStr = nextWeekStart.toISOString().slice(0, 10);
    const nextWeekEndStr = nextWeekEnd.toISOString().slice(0, 10);

    const [
      [weekTotals],
      [weekTarget],
      nextWeekTasks,
      focusInsights,
      analyticsWeekly,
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
      token ? analyticsServiceClient.getWeeklyReportMetrics(token, { isoHafta, startDate, endDate }) : Promise.resolve(null),
    ]);

    const hasData = (weekTotals?.tasksTotal ?? 0) > 0 || (weekTarget?.questionsTarget ?? 0) > 0 || (weekTotals?.reviewsDue ?? 0) > 0;
    const kpis: WeekKpis | null = hasData
      ? {
          tasksCompleted: weekTotals?.tasksCompleted ?? 0,
          tasksTotal: weekTotals?.tasksTotal ?? 0,
          tasksCarried: weekTotals?.tasksCarried ?? 0,
          questionsActual: weekTotals?.questionsActual ?? 0,
          questionsTarget: weekTarget?.questionsTarget ?? 0,
          reviewsDone: weekTotals?.reviewsDone ?? 0,
          reviewsDue: weekTotals?.reviewsDue ?? 0,
        }
      : null;

    return {
      isoHafta,
      startDate,
      endDate,
      kpis,
      subjectProgress: analyticsWeekly?.subjectProgress ?? [],
      bestTopics: analyticsWeekly?.bestTopics ?? [],
      worstTopics: analyticsWeekly?.worstTopics ?? [],
      wrongOpened: analyticsWeekly?.wrongOpened ?? 0,
      wrongResolved: analyticsWeekly?.wrongResolved ?? 0,
      nextWeekTasks,
      focusInsights,
    };
  } catch {
    return { isoHafta, startDate, endDate, kpis: null, subjectProgress: [], bestTopics: [], worstTopics: [], wrongOpened: 0, wrongResolved: 0, nextWeekTasks: [], focusInsights: [] };
  }
}
