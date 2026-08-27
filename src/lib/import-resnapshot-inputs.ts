import "server-only";
import { sql } from "drizzle-orm";
import type { PerSubjectMetric } from "@/domain/report";
import type { RlsTx } from "@/db/rls-client";
import type { ResnapshotInputProvider, ResnapshotInputs } from "@/application/daily-metrics";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";

/**
 * @fileoverview TEMPORARY (PLANNER-CUTOVER-CLOSE-A) — daily_metrics resnapshot
 * inputs for the one-shot backup restore path.
 *
 * Hybrid by necessity: the restored program_days / tasks live in the Planner DB
 * (read via the Planner API), while the restored study_sessions are still written
 * to the frozen Core table (a PROGRESS-EXPORT-IMPORT-CUTOVER concern), so the
 * Progress-side raw inputs are read from Core `study_sessions` via the import
 * transaction. ZERO Core `program_days` / `tasks` reads.
 *
 * Retired together with the Core `study_sessions` backup write.
 */
export function importResnapshotInputProvider(
  tx: RlsTx,
  authToken: string,
): ResnapshotInputProvider {
  return async (userId, date): Promise<ResnapshotInputs> => {
    const [[dayTotals], activityRows, planner, plannerStates] = await Promise.all([
      tx.execute<{
        total_questions: number;
        total_correct: number;
        total_wrong: number;
        total_blank: number;
        study_minutes: number;
        per_subject: Record<string, PerSubjectMetric>;
      }>(sql`
        select
          coalesce(sum(question_count), 0)::int as total_questions,
          coalesce(sum(correct), 0)::int as total_correct,
          coalesce(sum(wrong), 0)::int as total_wrong,
          coalesce(sum(blank), 0)::int as total_blank,
          coalesce(sum(duration_min), 0)::int as study_minutes,
          coalesce(
            (select jsonb_object_agg(subject_id, obj) from (
              select subject_id, jsonb_build_object(
                'questionCount', sum(question_count), 'correct', sum(correct), 'wrong', sum(wrong), 'blank', sum(blank)
              ) as obj
              from study_sessions where user_id = ${userId} and date = ${date}
              group by subject_id
            ) grouped),
            '{}'::jsonb
          ) as per_subject
        from study_sessions where user_id = ${userId} and date = ${date}
      `),
      tx.execute<{ date: string; total_questions: number }>(sql`
        select date::text as date, sum(question_count)::int as total_questions
        from study_sessions where user_id = ${userId}
        group by date
      `),
      plannerServiceClient.getDayMetricsInput(authToken, date),
      plannerServiceClient.getDayStates(authToken, date),
    ]);

    const activityByDate = new Map(activityRows.map((r) => [r.date, Number(r.total_questions)]));

    return {
      dayTotals: {
        total_questions: dayTotals?.total_questions ?? 0,
        total_correct: dayTotals?.total_correct ?? 0,
        total_wrong: dayTotals?.total_wrong ?? 0,
        total_blank: dayTotals?.total_blank ?? 0,
        study_minutes: dayTotals?.study_minutes ?? 0,
        per_subject: dayTotals?.per_subject ?? {},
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
  };
}
