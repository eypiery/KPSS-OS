import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsReadDb } from "@/db/rls-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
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
    const [threads, plannerToday, aiContext, dueReviewsRes, metric, catalogTopics] = await Promise.all([
      listAiThreadsCore(userId),

      token
        ? plannerServiceClient.getToday(token).catch(() => null)
        : Promise.resolve(null),
      progressServiceClient.systemGetAiContext(userId).catch(() => null),
      token
        ? progressServiceClient.getDueReviews(token).catch(() => null)
        : Promise.resolve(null),
      withRlsReadDb(userId, async (tx) => {
        const [metric] = await tx.execute<{
          totalQuestions: number;
          studyMinutes: number;
          streak: number;
        }>(sql`
          select
            coalesce(total_questions, 0)::int as "totalQuestions",
            coalesce(study_minutes, 0)::int as "studyMinutes",
            coalesce(streak, 0)::int as "streak"
          from daily_metrics
          where user_id = ${userId} and date = app_today()
          limit 1
        `);
        return metric ?? { totalQuestions: 0, studyMinutes: 0, streak: 0 };
      }),
      withRlsReadDb(userId, async (tx) => {
        return tx.execute<{ topicId: string; topicName: string; subjectName: string }>(sql`
          select t.id as "topicId", t.name as "topicName", s.name as "subjectName"
          from topics t
          join subjects s on s.id = t.subject_id
        `);
      }),
    ]);

    const catalogMap = new Map(catalogTopics.map((c) => [c.topicId, c]));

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
