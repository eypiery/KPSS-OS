import { sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import type { PerSubjectMetric } from "@/domain/report";
import type { ResnapshotInputs } from "./daily-metrics";

/**
 * @deprecated LEGACY (PLANNER-CUTOVER-A). Reads the daily_metrics resnapshot
 * inputs straight from Core `program_days` / `tasks` / `study_sessions`. The
 * normal runtime uses the Planner API + Progress API providers
 * (src/lib/resnapshot-inputs.ts). This exists ONLY for the legacy Core
 * study-session path and its gated integration coverage — it is NOT reachable
 * from any normal runtime entry point.
 */
export async function readLegacyResnapshotInputs(
  tx: RlsTx,
  ownerUserId: string,
  date: string,
): Promise<ResnapshotInputs> {
  const [dayTotals] = await tx.execute<{
    total_questions: number;
    total_correct: number;
    total_wrong: number;
    total_blank: number;
    study_minutes: number;
    per_subject: Record<string, PerSubjectMetric>;
  }>(sql`
    select
      coalesce((select sum(question_count) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_questions,
      coalesce((select sum(correct) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_correct,
      coalesce((select sum(wrong) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_wrong,
      coalesce((select sum(blank) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_blank,
      coalesce((select sum(duration_min) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as study_minutes,
      coalesce(
        (select jsonb_object_agg(subject_id, obj) from (
          select subject_id, jsonb_build_object(
            'questionCount', sum(question_count), 'correct', sum(correct), 'wrong', sum(wrong), 'blank', sum(blank)
          ) as obj
          from study_sessions where user_id = ${ownerUserId} and date = ${date}
          group by subject_id
        ) grouped),
        '{}'::jsonb
      ) as per_subject
  `);

  const [planner] = await tx.execute<{
    tasksTotal: number;
    tasksCompleted: number;
    tasksCarried: number;
    questionsTarget: number;
    isBuffer: boolean;
    isRestDay: boolean;
    phase: string | null;
  }>(sql`
    select
      count(t.id)::int as "tasksTotal",
      count(t.id) filter (where t.status = 'tamamlandi')::int as "tasksCompleted",
      count(t.id) filter (where t.carried_from_task_id is not null)::int as "tasksCarried",
      coalesce(sum(t.target_questions) filter (where t.type = 'soru_cozumu'), 0)::int as "questionsTarget",
      bool_or(p.is_buffer) as "isBuffer",
      bool_or(p.is_rest_day) as "isRestDay",
      max(p.phase::text) as "phase"
    from program_days p
    left join tasks t on t.program_day_id = p.id and t.user_id = p.user_id
    where p.user_id = ${ownerUserId} and p.date = ${date}
  `);

  const historyRows = await tx.execute<{ date: string; isNeutral: boolean; isActive: boolean }>(sql`
    select
      p.date::text as date,
      (p.is_buffer or p.is_rest_day or p.phase = 'sinav') as "isNeutral",
      (coalesce(ss.total_questions, 0) > 0 or coalesce(tc.tasks_completed, 0) > 0) as "isActive"
    from program_days p
    left join (
      select date, sum(question_count)::int as total_questions
      from study_sessions where user_id = ${ownerUserId} group by date
    ) ss on ss.date = p.date
    left join (
      select p2.date, count(*)::int as tasks_completed
      from tasks t2 join program_days p2 on p2.id = t2.program_day_id
      where t2.user_id = ${ownerUserId} and t2.status = 'tamamlandi'
      group by p2.date
    ) tc on tc.date = p.date
    where p.user_id = ${ownerUserId} and p.date <= ${date}
    order by p.date asc
  `);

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
      tasksTotal: planner?.tasksTotal ?? 0,
      tasksCompleted: planner?.tasksCompleted ?? 0,
      tasksCarried: planner?.tasksCarried ?? 0,
      questionsTarget: planner?.questionsTarget ?? 0,
      isBuffer: Boolean(planner?.isBuffer),
      isRestDay: Boolean(planner?.isRestDay),
      phase: planner?.phase ?? null,
    },
    dayStates: historyRows.map((r) => ({
      date: r.date,
      isNeutral: Boolean(r.isNeutral),
      isActive: Boolean(r.isActive),
    })),
  };
}

/** @deprecated LEGACY — provider factory bound to a Core tx. */
export function legacyResnapshotInputProvider(tx: RlsTx) {
  return (userId: string, date: string) => readLegacyResnapshotInputs(tx, userId, date);
}
