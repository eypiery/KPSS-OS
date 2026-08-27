import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";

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
    const token = await getAuthenticatedUserToken();
    if (!token) return null;

    // Settings now served by the standalone Settings API.
    const settingsDto = await settingsServiceClient.getSettings(token);

    // P1-B: `subjects` global katalog — `exam_question_count` artık
    // gerçek KPSS sınav yapısının canonical metadata'sıdır, kullanıcı
    // başına düzenlenemez (Phase1_Multiuser_Migration_Plan.md §6, "Subject
    // Settings" kararı). Burada yalnızca bilgi amaçlı okunur.
    const subjectRows = await withRlsDb(userId, async (tx) => {
      return tx.execute<SubjectWeightRow>(sql`
        select id as "id", name as "name", exam_question_count as "examQuestionCount"
        from subjects order by sort_order
      `);
    });

    const targetNets: Record<string, number> = {};
    for (const [subjectId, net] of Object.entries(settingsDto?.targetNets ?? {})) {
      targetNets[subjectId] = Number(net);
    }

    return {
      email: user?.email ?? null,
      examDate: settingsDto?.examDate ?? "",
      targetNetTotal: settingsDto?.targetNetTotal ?? 0,
      targetNets,
      dailyReviewCap: settingsDto?.dailyReviewCap ?? 40,
      srDebtThreshold: settingsDto?.srDebtThreshold ?? 15,
      theme: settingsDto?.theme ?? "dark",
      subjects: subjectRows,
    };
  } catch {
    return null;
  }
}
