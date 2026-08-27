import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type PhaseWeightRow = { subjectId: string; subjectName: string; targetSharePct: number | null; actualSharePct: number | null };

export type FazRaporData = {
  faz: string;
  startDate: string | null;
  endDate: string | null;
  tasksTotal: number;
  tasksCompleted: number;
  tasksCarried: number;
  questionsActual: number;
  questionsTarget: number;
  weightCompliance: PhaseWeightRow[];
};

const EMPTY = (faz: string): FazRaporData => ({
  faz,
  startDate: null,
  endDate: null,
  tasksTotal: 0,
  tasksCompleted: 0,
  tasksCarried: 0,
  questionsActual: 0,
  questionsTarget: 0,
  weightCompliance: [],
});

/**
 * ANALYTICS-CUTOVER-CLOSE-A: Faz rapor data loader derives questions from Analytics API.
 * Uses verified JWT for actor identity; zero direct ProgressServiceClient imports.
 */
export async function getFazRaporData(faz: string): Promise<FazRaporData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY(faz);

  try {
    const token = await getAuthenticatedUserToken();

    const [range, taskTotals, cumulativeTargetRows, subjects] = await Promise.all([
      withRlsDb(userId, async (tx) => {
        const [r] = await tx.execute<{ startDate: string | null; endDate: string | null }>(sql`
          select min(date)::text as "startDate", max(date)::text as "endDate"
          from program_days where user_id = ${userId} and phase = ${faz}::program_phase
        `);
        return r;
      }),
      withRlsDb(userId, async (tx) => {
        const [totals] = await tx.execute<{
          tasksTotal: number;
          tasksCompleted: number;
          tasksCarried: number;
          questionsTarget: number;
        }>(sql`
          select
            count(*)::int as "tasksTotal",
            count(*) filter (where t.status = 'tamamlandi')::int as "tasksCompleted",
            count(*) filter (where t.carried_from_task_id is not null)::int as "tasksCarried",
            coalesce(sum(t.target_questions) filter (where t.type = 'soru_cozumu'), 0)::int as "questionsTarget"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where t.user_id = ${userId} and p.phase = ${faz}::program_phase
        `);
        return totals;
      }),
      withRlsDb(userId, (tx) =>
        tx.execute<{ subjectId: string; target: number }>(sql`
          select t.subject_id as "subjectId", coalesce(sum(t.target_questions), 0)::int as "target"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where t.user_id = ${userId} and t.type = 'soru_cozumu' and p.phase = ${faz}::program_phase
          group by t.subject_id
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          select id as "id", name as "name" from subjects order by sort_order
        `),
      ),
    ]);

    if (!range?.startDate || !range?.endDate) return EMPTY(faz);
    const { startDate, endDate } = range;

    const phaseReport = token
      ? await analyticsServiceClient.getPhaseReportMetrics(token, { faz, startDate, endDate })
      : null;

    const questionsActual = phaseReport?.questionsActual ?? 0;
    const actualMap = new Map<string, number>();
    for (const item of phaseReport?.actualBySubject ?? []) {
      actualMap.set(item.subjectId, item.total);
    }

    const totalTarget = cumulativeTargetRows.reduce((sum, r) => sum + r.target, 0);
    const totalActual = questionsActual;
    const targetById = new Map(cumulativeTargetRows.map((r) => [r.subjectId, r.target]));

    const weightCompliance: PhaseWeightRow[] = subjects.map((s) => ({
      subjectId: s.id,
      subjectName: s.name,
      targetSharePct: totalTarget > 0 ? (100 * (targetById.get(s.id) ?? 0)) / totalTarget : null,
      actualSharePct: totalActual > 0 ? (100 * (actualMap.get(s.id) ?? 0)) / totalActual : null,
    }));

    return {
      faz,
      startDate,
      endDate,
      tasksTotal: taskTotals?.tasksTotal ?? 0,
      tasksCompleted: taskTotals?.tasksCompleted ?? 0,
      tasksCarried: taskTotals?.tasksCarried ?? 0,
      questionsActual,
      questionsTarget: taskTotals?.questionsTarget ?? 0,
      weightCompliance,
    };
  } catch {
    return EMPTY(faz);
  }
}
