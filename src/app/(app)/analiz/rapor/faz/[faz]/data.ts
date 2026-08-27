import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { resolveCoreSubjectIds } from "@/lib/temporary-curriculum-core-id-compat";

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
 * PLANNER-CUTOVER-A: phase date range + task/question totals come from the Planner
 * API (canonical phases are contiguous date ranges); question ACTUALs stay on the
 * Analytics API. The Core global `subjects` catalog is read directly (not a Planner
 * table); subjectKey -> Core subject UUID via temporary-curriculum-core-id-compat.
 */
export async function getFazRaporData(faz: string): Promise<FazRaporData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY(faz);

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return EMPTY(faz);

    const [overview, subjects] = await Promise.all([
      plannerServiceClient.getProgramOverview(token),
      withRlsDb(userId, (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          select id as "id", name as "name" from subjects order by sort_order
        `),
      ),
    ]);

    const phaseDates = overview.days.filter((d) => d.phase === faz).map((d) => d.date).sort();
    const startDate = phaseDates[0] ?? null;
    const endDate = phaseDates[phaseDates.length - 1] ?? null;
    if (!startDate || !endDate) return EMPTY(faz);

    const [range, phaseReport] = await Promise.all([
      plannerServiceClient.getRangeSummary(token, startDate, endDate),
      analyticsServiceClient.getPhaseReportMetrics(token, { faz, startDate, endDate }),
    ]);
    const coreIdByKey = await resolveCoreSubjectIds(userId, Object.keys(range.targetBySubjectKey));

    const targetById = new Map<string, number>();
    for (const [key, n] of Object.entries(range.targetBySubjectKey)) {
      const coreId = coreIdByKey.get(key);
      if (coreId) targetById.set(coreId, n);
    }

    const questionsActual = phaseReport?.questionsActual ?? 0;
    const actualMap = new Map<string, number>();
    for (const item of phaseReport?.actualBySubject ?? []) actualMap.set(item.subjectId, item.total);

    const totalTarget = [...targetById.values()].reduce((a, b) => a + b, 0);
    const totalActual = questionsActual;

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
      tasksTotal: range.tasksTotal,
      tasksCompleted: range.tasksCompleted,
      tasksCarried: range.tasksCarried,
      questionsActual,
      questionsTarget: range.questionsTarget,
      weightCompliance,
    };
  } catch {
    return EMPTY(faz);
  }
}
