import "server-only";
import { sql } from "drizzle-orm";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { getIsoWeekString } from "@/domain/insight-rules";

async function getOwnerUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export type WeekSummaryItem = { isoWeek: string };
export type ExamListItem = { id: string; name: string; date: string };
export type PhaseListItem = { phase: string; lastDate: string };

export type RaporlarIndexData = {
  weeks: WeekSummaryItem[];
  exams: ExamListItem[];
  phases: PhaseListItem[];
};

const EMPTY: RaporlarIndexData = { weeks: [], exams: [], phases: [] };

/**
 * Bölüm 6.12/15.6 — Raporlar index: türetilmiş rapor tiplerinin (haftalık,
 * deneme, faz) ters kronolojik listesi. Hiçbir rapor burada materyalize
 * edilmez (RT2-16); yalnızca hangi anahtarların (isoHafta/examId/faz)
 * mevcut olduğu listelenir, detay ilgili alt rotada okuma-anında hesaplanır.
 * Deneme raporu ayrı bir sayfa değildir — S3'te zaten inşa edilmiş
 * `/denemeler/[id]/analiz`e link verir (RT2-16 çift-materyalizasyon karşıtı
 * ilkesiyle tutarlı, Mimarinin kendi dizin diyagramıyla — Bölüm 19 — uyumlu).
 */
export async function getRaporlarIndexData(): Promise<RaporlarIndexData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    return await withRlsDb(userId, async (tx) => {
      const dateRows = await tx.execute<{ date: string }>(sql`
        select distinct date::text as "date" from daily_metrics where user_id = ${userId} order by date desc
      `);
      const isoWeeks = [...new Set(dateRows.map((r) => getIsoWeekString(new Date(`${r.date}T00:00:00Z`))))];
      isoWeeks.sort().reverse();

      const exams = await tx.execute<ExamListItem>(sql`
        select id as "id", name as "name", date::text as "date"
        from exams where user_id = ${userId} order by date desc, created_at desc
      `);

      const phaseRows = await tx.execute<PhaseListItem>(sql`
        select phase::text as "phase", max(date)::text as "lastDate"
        from program_days
        where user_id = ${userId} and date <= app_today()
        group by phase
        order by max(date) desc
      `);

      return {
        weeks: isoWeeks.map((isoWeek) => ({ isoWeek })),
        exams,
        phases: phaseRows,
      };
    });
  } catch {
    return EMPTY;
  }
}
