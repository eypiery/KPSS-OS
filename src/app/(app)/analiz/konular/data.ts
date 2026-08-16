import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type KonuListItem = {
  id: string;
  name: string;
  subjectId: string;
  subjectName: string;
  masteryScore: number;
  questionsSolved: number;
  accuracyPct: number | null;
  openWrongCount: number;
  srStep: number | null;
  lastStudiedDate: string | null;
};

/**
 * Bölüm 6.5 — Konular: ders→konu hakimiyet haritası, hakimiyet artan
 * varsayılan sıra. Filtreler (zayıf/gelişiyor/güçlü, >14 gün dokunulmamış,
 * açık yanlışlı) client-side uygulanır (Yanlış Defteri'ndeki desenle aynı).
 */
export async function getKonularData(): Promise<KonuListItem[]> {
  const userId = await getOwnerUserId();
  if (!userId) return [];

  try {
    return await withRlsDb(userId, async (tx) => {
      const rows = await tx.execute<KonuListItem>(sql`
        select
          t.id as "id", t.name as "name", t.subject_id as "subjectId", s.name as "subjectName",
          coalesce(utp.mastery_score, 0) as "masteryScore",
          coalesce(ss.total_questions, 0)::int as "questionsSolved",
          case when coalesce(ss.total_questions, 0) > 0 then (100.0 * ss.total_correct / ss.total_questions)::float else null end as "accuracyPct",
          coalesce(wa.open_count, 0)::int as "openWrongCount",
          si.current_step as "srStep",
          ss.last_date::text as "lastStudiedDate"
        from topics t
        join subjects s on s.id = t.subject_id
        left join user_topic_progress utp on utp.topic_id = t.id and utp.user_id = ${userId}
        left join (
          select topic_id, sum(question_count)::int as total_questions, sum(correct)::int as total_correct, max(date) as last_date
          from study_sessions where user_id = ${userId} group by topic_id
        ) ss on ss.topic_id = t.id
        left join (
          select topic_id, count(*)::int as open_count from wrong_answers
          where user_id = ${userId} and status = 'acik' group by topic_id
        ) wa on wa.topic_id = t.id
        left join sr_items si on si.topic_id = t.id and si.ref_type = 'konu' and si.status = 'aktif'
        order by coalesce(utp.mastery_score, 0) asc
      `);
      return rows;
    });
  } catch {
    return [];
  }
}
