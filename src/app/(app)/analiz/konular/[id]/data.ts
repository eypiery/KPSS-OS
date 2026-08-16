import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type KonuDetay = {
  id: string;
  name: string;
  subjectName: string;
  isCompleted: boolean;
  masteryScore: number;
  masteryComponents: { accuracy: number; srLevel: number; exam: number | null } | null;
  wrongAnswers: { id: string; mistakeReason: string; correctReasoning: string; status: string }[];
  srReviews: { id: string; reviewedAt: string; result: string; stepBefore: number; stepAfter: number }[];
};

/** Bölüm 6.5 — Konu detayı: hakimiyet bileşen dökümü + yanlış kayıtları + SR geçmişi. */
export async function getKonuDetay(topicId: string): Promise<KonuDetay | null> {
  const userId = await getOwnerUserId();
  if (!userId) return null;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [topic] = await tx.execute<{
        id: string;
        name: string;
        subjectName: string;
        isCompleted: boolean;
        masteryScore: number;
        masteryComponents: { accuracy: number; srLevel: number; exam: number | null } | null;
      }>(sql`
        select t.id as "id", t.name as "name", s.name as "subjectName",
               coalesce(utp.is_completed, false) as "isCompleted",
               coalesce(utp.mastery_score, 0) as "masteryScore",
               utp.mastery_components as "masteryComponents"
        from topics t
        join subjects s on s.id = t.subject_id
        left join user_topic_progress utp on utp.topic_id = t.id and utp.user_id = ${userId}
        where t.id = ${topicId}
      `);
      if (!topic) return null;

      const wrongAnswers = await tx.execute<{
        id: string;
        mistakeReason: string;
        correctReasoning: string;
        status: string;
      }>(sql`
        select id as "id", mistake_reason as "mistakeReason", correct_reasoning as "correctReasoning", status::text as "status"
        from wrong_answers where user_id = ${userId} and topic_id = ${topicId}
        order by created_at desc
      `);

      const srReviews = await tx.execute<{
        id: string;
        reviewedAt: string;
        result: string;
        stepBefore: number;
        stepAfter: number;
      }>(sql`
        select sr.id as "id", sr.reviewed_at::text as "reviewedAt", sr.result::text as "result",
               sr.step_before as "stepBefore", sr.step_after as "stepAfter"
        from sr_reviews sr
        join sr_items si on si.id = sr.sr_item_id
        where si.topic_id = ${topicId} and si.user_id = ${userId} and si.ref_type = 'konu'
        order by sr.reviewed_at desc
      `);

      return { ...topic, wrongAnswers, srReviews };
    });
  } catch {
    return null;
  }
}
