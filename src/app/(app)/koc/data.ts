import "server-only";
import { CANONICAL_TOPICS, getSubjectByKey } from "@kpss/curriculum";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { getTodayComputedMetrics } from "@/lib/derived-daily-metrics";
import { listAiThreadsCore } from "@/application/ai/coach";
import type { AiCoachThread } from "@/application/ai/types";

export type KocStudyContext = {
  todayQuestions: number;
  todayStudyMinutes: number;
  streakDays: number;
  dueReviewsCount: number;
  unresolvedMistakesCount: number;
  atRiskTopics: Array<{
    id: string;
    label: string;
  }>;
  todayTasks: Array<{
    id: string;
    title: string;
    status: string;
    type: string;
  }>;
};

export type KocPageInitialData = {
  threads: AiCoachThread[];
  studyContext: KocStudyContext | null;
};

export async function getKocInitialData(): Promise<KocPageInitialData> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      threads: [],
      studyContext: null,
    };
  }

  const userId = user.id;
  const token = await getAuthenticatedUserToken();

  try {
    const [threads, plannerToday, aiContext, dueReviewsRes, metric] = await Promise.all([
      listAiThreadsCore(userId),

      token
        ? plannerServiceClient.getToday(token).catch(() => null)
        : Promise.resolve(null),
      progressServiceClient.systemGetAiContext(userId).catch(() => null),
      token
        ? progressServiceClient.getDueReviews(token).catch(() => null)
        : Promise.resolve(null),
      // DAILY-METRICS-NONCRON-CUTOVER-A — today's totals/streak derive live
      // from the Planner API + Progress API (same formula as Dashboard/TopBar),
      // never from Core `daily_metrics`.
      token
        ? getTodayComputedMetrics(userId, token).catch(() => ({ totalQuestions: 0, studyMinutes: 0, streak: 0 }))
        : Promise.resolve({ totalQuestions: 0, studyMinutes: 0, streak: 0 }),
    ]);

    const catalogMap = new Map<string, { topicName: string; subjectName: string }>();
    for (const t of CANONICAL_TOPICS) {
      const subj = getSubjectByKey(t.subjectKey);
      const subjName = subj?.name ?? "Ders";
      catalogMap.set(t.key, { topicName: t.name, subjectName: subjName });
      catalogMap.set(t.name, { topicName: t.name, subjectName: subjName });
    }

    const atRiskTopics = (dueReviewsRes?.items ?? []).slice(0, 3).map((item) => {
      const cat = catalogMap.get(item.topicId ?? "");
      return {
        id: item.id,
        label: cat ? `${cat.subjectName} · ${cat.topicName}` : "Tekrar maddesi",
      };
    });

    const studyContext: KocStudyContext = {
      todayQuestions: aiContext?.todayQuestions ?? metric?.totalQuestions ?? 0,
      todayStudyMinutes: aiContext?.todayStudyMinutes ?? metric?.studyMinutes ?? 0,
      streakDays: metric?.streak ?? 0,
      dueReviewsCount: aiContext?.dueReviewsCount ?? dueReviewsRes?.items.length ?? 0,
      unresolvedMistakesCount: aiContext?.waBacklogCount ?? 0,
      atRiskTopics,
      todayTasks: [],
    };


    const todayTasks = (plannerToday?.programDay?.tasks ?? []).slice(0, 5).map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      type: t.type,
    }));

    return {
      threads,
      studyContext: { ...studyContext, todayTasks },
    };
  } catch (err) {
    console.error("[koc/data] getKocInitialData başarısız:", err instanceof Error ? err.message : err);
    return {
      threads: [],
      studyContext: null,
    };
  }
}
