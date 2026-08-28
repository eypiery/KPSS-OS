import "server-only";
import { CANONICAL_SUBJECTS } from "@kpss/curriculum";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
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

  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return null;

    // Settings now served by the standalone Settings API.
    const settingsDto = await settingsServiceClient.getSettings(token);

    // CORE-STATIC-RUNTIME-DECOUPLE-A: subjects metadata from canonical curriculum package
    const subjectRows: SubjectWeightRow[] = CANONICAL_SUBJECTS.map((s) => ({
      id: s.key,
      name: s.name,
      examQuestionCount: s.examQuestionCount,
    }));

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
