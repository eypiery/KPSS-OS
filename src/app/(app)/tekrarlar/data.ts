import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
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
 *
 * `queue`, `cap`'e (settings'ten) bağımlı olduğundan AYRI bir transaction
 * yerine `settingsRow` ile AYNI transaction'da sıralı çalıştırılır — her
 * `withRlsDb` çağrısı kendi `set_config`/`set local role`/commit turunu
 * ödediğinden (ölçüldü: boş bir RLS transaction'ı tek başına aynı-transaction
 * içindeki bir ek sorgudan çok daha pahalı), bağımlı bir adım için ikinci bir
 * transaction açmak saf kayıptır. `totalRow` ise gerçekten bağımsız olduğundan
 * kendi paralel transaction'ında kalır (Bölüm 23.2).
 *
 * Perf notu: `cap`'i `LIMIT (skaler alt sorgu)` ile tek sorguya gömen bir
 * varyant denendi ve temiz bir production benchmark'ında ölçüldü — medyan
 * TTFB 1143ms'den 1237ms'e çıktı (%8 kötüleşme, kazanç değil), bu yüzden
 * geri alındı.
 */
export async function getTekrarlarData(): Promise<TekrarlarData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    const [queue, [totalRow]] = await Promise.all([
      withRlsDb(userId, async (tx) => {
        const [settingsRow] = await tx.execute<{ dailyReviewCap: number }>(sql`
          select daily_review_cap as "dailyReviewCap" from settings where user_id = ${userId}
        `);
        const cap = settingsRow?.dailyReviewCap ?? 40;

        return tx.execute<TekrarQueueItem>(sql`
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
      }),
      withRlsDb(userId, (tx) =>
        tx.execute<{ total: number }>(sql`
          select count(*)::int as "total" from sr_items
          where user_id = ${userId} and status = 'aktif' and next_review_date <= app_today()
        `),
      ),
    ]);

    return { queue, totalDue: totalRow.total };
  } catch {
    return EMPTY;
  }
}

/**
 * Dashboard yalnızca sayıyı gösterir (bkz. `dashboard-data.ts`), kuyruğun
 * kendisini hiç render etmez — tam `queue` sorgusunu (join'li, `cap` kadar
 * satır) çekmek orada saf israftı. Bu yüzden ayrı, hafif bir fonksiyon.
 */
export async function getReviewQueueCount(): Promise<number> {
  const userId = await getOwnerUserId();
  if (!userId) return 0;

  try {
    const [row] = await withRlsDb(userId, (tx) =>
      tx.execute<{ total: number }>(sql`
        select count(*)::int as "total" from sr_items
        where user_id = ${userId} and status = 'aktif' and next_review_date <= app_today()
      `),
    );
    return row?.total ?? 0;
  } catch {
    return 0;
  }
}
