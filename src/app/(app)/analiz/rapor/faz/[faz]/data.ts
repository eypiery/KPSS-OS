import "server-only";
import { CANONICAL_SUBJECTS } from "@kpss/curriculum";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";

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
 * Analytics API.
 * CORE-STATIC-RUNTIME-DECOUPLE-A: canonical subjects from @kpss/curriculum.
 */
export async function getFazRaporData(faz: string): Promise<FazRaporData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY(faz);

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return EMPTY(faz);

    const [overview, range, phaseReport] = await Promise.all([
      plannerServiceClient.getProgramOverview(token),
      (async () => {
        const ov = await plannerServiceClient.getProgramOverview(token);
        const pDates = ov.days.filter((d) => d.phase === faz).map((d) => d.date).sort();
        const sDate = pDates[0] ?? null;
        const eDate = pDates[pDates.length - 1] ?? null;
        if (!sDate || !eDate) return null;
        return plannerServiceClient.getRangeSummary(token, sDate, eDate);
      })(),
      (async () => {
        const ov = await plannerServiceClient.getProgramOverview(token);
        const pDates = ov.days.filter((d) => d.phase === faz).map((d) => d.date).sort();
        const sDate = pDates[0] ?? null;
        const eDate = pDates[pDates.length - 1] ?? null;
        if (!sDate || !eDate) return null;
        return analyticsServiceClient.getPhaseReportMetrics(token, { faz, startDate: sDate, endDate: eDate });
      })(),
    ]);

    const phaseDates = overview.days.filter((d) => d.phase === faz).map((d) => d.date).sort();
    const startDate = phaseDates[0] ?? null;
    const endDate = phaseDates[phaseDates.length - 1] ?? null;
    if (!startDate || !endDate || !range) return EMPTY(faz);

    const targetById = new Map<string, number>();
    for (const [key, n] of Object.entries(range.targetBySubjectKey)) {
      targetById.set(key, n);
    }

    const questionsActual = phaseReport?.questionsActual ?? 0;
    const actualMap = new Map<string, number>();
    for (const item of phaseReport?.actualBySubject ?? []) actualMap.set(item.subjectId, item.total);

    const totalTarget = [...targetById.values()].reduce((a, b) => a + b, 0);
    const totalActual = questionsActual;

    const weightCompliance: PhaseWeightRow[] = CANONICAL_SUBJECTS.map((s) => ({
      subjectId: s.key,
      subjectName: s.name,
      targetSharePct: totalTarget > 0 ? (100 * (targetById.get(s.key) ?? 0)) / totalTarget : null,
      actualSharePct: totalActual > 0 ? (100 * (actualMap.get(s.key) ?? 0)) / totalActual : null,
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
