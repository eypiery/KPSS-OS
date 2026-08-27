import "server-only";
import { getAuthenticatedUserToken } from "@/lib/supabase/server";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { getPlayableLessons, getSubjectLabel } from "@kpss/study-content";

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

/**
 * ANALYTICS-CUTOVER-A: Konu detayı routed through Progress API & Content taxonomy metadata.
 * Uses verified JWT for actor identity; zero direct Core Progress DB access.
 */
export async function getKonuDetay(topicId: string): Promise<KonuDetay | null> {
  try {
    const token = await getAuthenticatedUserToken();
    if (!token) return null;

    const [topicProgress, allWrongs] = await Promise.all([
      progressServiceClient.getTopicProgress(token, topicId),
      progressServiceClient.listWrongAnswers(token),
    ]);

    const lessons = getPlayableLessons();
    const lesson = lessons.find((l) => l.topicSlug === topicId);
    const topicName = lesson ? lesson.topicTitle : topicId;
    const subjectName = lesson ? lesson.subjectLabel : getSubjectLabel(topicId.split("-")[0]?.toLowerCase() || "matematik");

    const topicWrongs = (allWrongs?.items ?? [])
      .filter((w) => w.topicId === topicId)
      .map((w) => ({
        id: w.id,
        mistakeReason: w.mistakeReason,
        correctReasoning: w.correctReasoning,
        status: w.status,
      }));

    return {
      id: topicId,
      name: topicName,
      subjectName,
      isCompleted: topicProgress?.isCompleted ?? false,
      masteryScore: topicProgress?.masteryScore ?? 0,
      masteryComponents: topicProgress?.masteryComponents
        ? {
            accuracy: topicProgress.masteryComponents.accuracy,
            srLevel: topicProgress.masteryComponents.srLevel,
            exam: topicProgress.masteryComponents.exam,
          }
        : null,
      wrongAnswers: topicWrongs,
      srReviews: [],
    };
  } catch {
    return null;
  }
}
