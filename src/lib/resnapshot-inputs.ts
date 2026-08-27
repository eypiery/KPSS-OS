import "server-only";
import type { PlannerDayMetricsInputDto, PlannerDayStateDto, StudyDaySessionTotalsDto } from "@kpss/contracts";
import type { ResnapshotInputProvider, ResnapshotInputs } from "@/application/daily-metrics";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";

/**
 * @fileoverview PLANNER-CUTOVER-A — builds the daily_metrics resnapshot inputs
 * from the Planner API + Progress API. Planner-owned raw state via the Planner
 * service; Progress-owned raw state via the Progress service; zero Core
 * program_days / tasks / study_sessions reads.
 */

function merge(
  dayTotals: StudyDaySessionTotalsDto,
  dailyActivity: Array<{ date: string; totalQuestions: number }>,
  planner: PlannerDayMetricsInputDto,
  plannerStates: PlannerDayStateDto[],
): ResnapshotInputs {
  const activityByDate = new Map(dailyActivity.map((a) => [a.date, a.totalQuestions]));
  return {
    dayTotals: {
      total_questions: dayTotals.totalQuestions,
      total_correct: dayTotals.totalCorrect,
      total_wrong: dayTotals.totalWrong,
      total_blank: dayTotals.totalBlank,
      study_minutes: dayTotals.studyMinutes,
      per_subject: dayTotals.perSubject,
    },
    planner: {
      tasksTotal: planner.tasksTotal,
      tasksCompleted: planner.tasksCompleted,
      tasksCarried: planner.tasksCarried,
      questionsTarget: planner.questionsTarget,
      isBuffer: planner.isBuffer,
      isRestDay: planner.isRestDay,
      phase: planner.phase,
    },
    dayStates: plannerStates.map((s) => ({
      date: s.date,
      isNeutral: s.isNeutral,
      isActive: s.hasCompletedTask || (activityByDate.get(s.date) ?? 0) > 0,
    })),
  };
}

/** For system flows (cron) — no user JWT, uses x-service-auth. */
export function systemResnapshotInputProvider(): ResnapshotInputProvider {
  return async (userId, date) => {
    const [dayTotals, dailyActivity, planner, plannerStates] = await Promise.all([
      progressServiceClient.systemGetDaySessionTotals(userId, date),
      progressServiceClient.systemGetDailyActivity(userId, date),
      plannerServiceClient.systemGetDayMetricsInput(userId, date),
      plannerServiceClient.systemGetDayStates(userId, date),
    ]);
    return merge(dayTotals, dailyActivity, planner, plannerStates);
  };
}

/** For user-initiated flows (study-session side effects, import) — forwards the JWT. */
export function userResnapshotInputProvider(authToken: string): ResnapshotInputProvider {
  return async (_userId, date) => {
    const [dayTotals, dailyActivity, planner, plannerStates] = await Promise.all([
      progressServiceClient.getDaySessionTotals(authToken, date),
      progressServiceClient.getDailyActivity(authToken, date),
      plannerServiceClient.getDayMetricsInput(authToken, date),
      plannerServiceClient.getDayStates(authToken, date),
    ]);
    return merge(dayTotals, dailyActivity, planner, plannerStates);
  };
}
