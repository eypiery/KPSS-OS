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

export type TekrarQueueItem = {
  id: string;
  refType: "konu" | "yanlis";
  label: string;
  currentStep: number;
  nextReviewDate: string;
};

export type TekrarlarData = {
  queue: TekrarQueueItem[];
  totalDue: number;
};

const EMPTY: TekrarlarData = { queue: [], totalDue: 0 };

/**
 * Bölüm 6.7/15.3 — bugünün tekrar kuyruğu: aktif ve vadesi gelmiş `sr_items`,
 * `next_review_date` artan sırayla, `settings.daily_review_cap` ile sınırlı
 * (S2-A: basit tarih sıralaması — RT2-12'nin plan-ağırlıklı önceliklendirmesi
 * Insight Engine'e bağlı olduğundan sonraki bir sprinte bırakıldı).
 */
export async function getTekrarlarData(): Promise<TekrarlarData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [settingsRow] = await tx.execute<{ dailyReviewCap: number }>(sql`
        select daily_review_cap as "dailyReviewCap" from settings where user_id = ${userId}
      `);
      const cap = settingsRow?.dailyReviewCap ?? 40;

      const [{ total }] = await tx.execute<{ total: number }>(sql`
        select count(*)::int as "total" from sr_items
        where user_id = ${userId} and status = 'aktif' and next_review_date <= app_today()
      `);

      const queue = await tx.execute<TekrarQueueItem>(sql`
        select
          si.id as "id",
          si.ref_type::text as "refType",
          coalesce(s.name || ' · ' || t.name, wa.correct_reasoning, 'Tekrar maddesi') as "label",
          si.current_step as "currentStep",
          si.next_review_date::text as "nextReviewDate"
        from sr_items si
        left join topics t on t.id = si.topic_id
        left join subjects s on s.id = t.subject_id
        left join wrong_answers wa on wa.id = si.wrong_answer_id
        where si.user_id = ${userId} and si.status = 'aktif' and si.next_review_date <= app_today()
        order by si.next_review_date asc
        limit ${cap}
      `);

      return { queue, totalDue: total };
    });
  } catch {
    return EMPTY;
  }
}
