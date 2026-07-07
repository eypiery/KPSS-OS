import "server-only";
import { sql } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

async function getOwnerUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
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
 * Bölüm 6.12 — Faz kapanış raporu: "faz hedefleri vs gerçekleşme". Şemada
 * ayrı bir "faz hedefi" alanı yoktur; zaten var olan formüller (görev
 * tamamlama oranı, soru hacmi, kümülatif ağırlık uyumu — `dersler/data.ts`/
 * R7 ile birebir aynı sorgu) fazın kendi `program_days` tarih aralığına
 * (v3 seed'den okunur, kod içinde tarih hardcode edilmez) uygulanır.
 */
export async function getFazRaporData(faz: string): Promise<FazRaporData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY(faz);

  try {
    return await withRlsDb(userId, async (tx) => {
      const [range] = await tx.execute<{ startDate: string | null; endDate: string | null }>(sql`
        select min(date)::text as "startDate", max(date)::text as "endDate"
        from program_days where user_id = ${userId} and phase = ${faz}::program_phase
      `);
      if (!range?.startDate || !range?.endDate) return EMPTY(faz);

      const { startDate, endDate } = range;

      const [taskTotals] = await tx.execute<{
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
        where t.user_id = ${userId} and p.date >= ${startDate} and p.date <= ${endDate}
      `);

      const [{ questionsActual }] = await tx.execute<{ questionsActual: number }>(sql`
        select coalesce(sum(question_count), 0)::int as "questionsActual"
        from study_sessions where user_id = ${userId} and date >= ${startDate} and date <= ${endDate}
      `);

      const cumulativeTargetRows = await tx.execute<{ subjectId: string; target: number }>(sql`
        select t.subject_id as "subjectId", coalesce(sum(t.target_questions), 0)::int as "target"
        from tasks t
        join program_days p on p.id = t.program_day_id
        where t.user_id = ${userId} and t.type = 'soru_cozumu' and p.date >= ${startDate} and p.date <= ${endDate}
        group by t.subject_id
      `);
      const actualRows = await tx.execute<{ subjectId: string; total: number }>(sql`
        select subject_id as "subjectId", coalesce(sum(question_count), 0)::int as "total"
        from study_sessions
        where user_id = ${userId} and date >= ${startDate} and date <= ${endDate}
        group by subject_id
      `);
      const subjects = await tx.execute<{ id: string; name: string }>(sql`
        select id as "id", name as "name" from subjects where user_id = ${userId} order by sort_order
      `);
      const totalTarget = cumulativeTargetRows.reduce((sum, r) => sum + r.target, 0);
      const totalActual = actualRows.reduce((sum, r) => sum + r.total, 0);
      const targetById = new Map(cumulativeTargetRows.map((r) => [r.subjectId, r.target]));
      const actualById = new Map(actualRows.map((r) => [r.subjectId, r.total]));
      const weightCompliance: PhaseWeightRow[] = subjects.map((s) => ({
        subjectId: s.id,
        subjectName: s.name,
        targetSharePct: totalTarget > 0 ? (100 * (targetById.get(s.id) ?? 0)) / totalTarget : null,
        actualSharePct: totalActual > 0 ? (100 * (actualById.get(s.id) ?? 0)) / totalActual : null,
      }));

      return {
        faz,
        startDate,
        endDate,
        tasksTotal: taskTotals.tasksTotal,
        tasksCompleted: taskTotals.tasksCompleted,
        tasksCarried: taskTotals.tasksCarried,
        questionsActual,
        questionsTarget: taskTotals.questionsTarget,
        weightCompliance,
      };
    });
  } catch {
    return EMPTY(faz);
  }
}
