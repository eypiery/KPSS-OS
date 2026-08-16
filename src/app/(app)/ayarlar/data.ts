import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

export type SubjectWeightRow = { id: string; name: string; examQuestionCount: number };

export type AyarlarData = {
  email: string | null;
  examDate: string;
  targetNetTotal: number;
  targetNets: Record<string, number>;
  dailyReviewCap: number;
  srDebtThreshold: number;
  theme: string;
  subjects: SubjectWeightRow[];
};

/** Bölüm 6.13 — Ayarlar: tüm ayarlanabilir parametrelerin okunması. */
export async function getAyarlarData(): Promise<AyarlarData | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;
  const userId = user.id;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [settingsRow] = await tx.execute<{
        examDate: string;
        targetNetTotal: number;
        targetNets: Record<string, string | number>;
        dailyReviewCap: number;
        srDebtThreshold: number;
        theme: string;
      }>(sql`
        select exam_date::text as "examDate", target_net_total::float as "targetNetTotal",
               target_nets as "targetNets", daily_review_cap as "dailyReviewCap",
               sr_debt_threshold as "srDebtThreshold", theme as "theme"
        from settings where user_id = ${userId}
      `);

      // P1-B: `subjects` global katalog — `exam_question_count` artık
      // gerçek KPSS sınav yapısının canonical metadata'sıdır, kullanıcı
      // başına düzenlenemez (Phase1_Multiuser_Migration_Plan.md §6, "Subject
      // Settings" kararı). Burada yalnızca bilgi amaçlı okunur.
      const subjectRows = await tx.execute<SubjectWeightRow>(sql`
        select id as "id", name as "name", exam_question_count as "examQuestionCount"
        from subjects order by sort_order
      `);

      const targetNets: Record<string, number> = {};
      for (const [subjectId, net] of Object.entries(settingsRow?.targetNets ?? {})) {
        targetNets[subjectId] = Number(net);
      }

      return {
        email: user?.email ?? null,
        examDate: settingsRow?.examDate ?? "",
        targetNetTotal: settingsRow?.targetNetTotal ?? 0,
        targetNets,
        dailyReviewCap: settingsRow?.dailyReviewCap ?? 40,
        srDebtThreshold: settingsRow?.srDebtThreshold ?? 15,
        theme: settingsRow?.theme ?? "dark",
        subjects: subjectRows,
      };
    });
  } catch {
    return null;
  }
}
