import "server-only";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { getIsoWeekDateRange } from "@/domain/report";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";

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
      weekRange,
      weekActivity,
      plannerNextWeekTasks,
      focusInsights,
      analyticsWeekly,
    ] = await Promise.all([
      token
        ? plannerServiceClient.getRangeSummary(token, startDate, endDate).catch(() => null)
        : Promise.resolve(null),
      // DAILY-METRICS-NONCRON-CUTOVER-A — questionsActual derives from the
      // Progress API's per-date activity feed (same source `getTodayComputedMetrics`/
      // Dashboard use), never from Core `daily_metrics`.
      token ? progressServiceClient.getDailyActivity(token, endDate) : Promise.resolve([]),
      token
        ? plannerServiceClient.getRangeTasks(token, nextWeekStartStr, nextWeekEndStr).catch(() => [])
        : Promise.resolve([]),
      // INSIGHTS-CUTOVER-A — persisted insights for the week come from the Analytics service.
      token
        ? analyticsServiceClient
            .listInsights(token, { from: startDate, to: endDate, orderBySeverity: true, limit: 200 })
            .then((rows) => rows.map((r) => ({ id: r.id, title: r.title, severity: r.severity })))
        : Promise.resolve([] as FocusInsight[]),
      token ? analyticsServiceClient.getWeeklyReportMetrics(token, { isoHafta, startDate, endDate }) : Promise.resolve(null),
    ]);

    const questionsTarget = weekRange?.questionsTarget ?? 0;
    const questionsActual = weekActivity
      .filter((a) => a.date >= startDate && a.date <= endDate)
      .reduce((sum, a) => sum + a.totalQuestions, 0);
    const nextWeekTasks: NextWeekTask[] = plannerNextWeekTasks.map((t) => ({
      id: t.id,
      title: t.title,
      date: t.date,
    }));

    // reviewsDone/reviewsDue mirror the ONE canonical `daily_metrics` formula
    // (`application/daily-metrics.ts`), which always derives both as 0.
    const hasData = (weekRange?.tasksTotal ?? 0) > 0 || questionsTarget > 0;
    const kpis: WeekKpis | null = hasData
      ? {
          tasksCompleted: weekRange?.tasksCompleted ?? 0,
          tasksTotal: weekRange?.tasksTotal ?? 0,
          tasksCarried: weekRange?.tasksCarried ?? 0,
          questionsActual,
          questionsTarget,
          reviewsDone: 0,
          reviewsDue: 0,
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
