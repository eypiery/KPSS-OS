import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsReadDb } from "@/db/rls-client";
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

  try {
    const [threads, studyContext] = await Promise.all([
      listAiThreadsCore(userId),
      withRlsReadDb(userId, async (tx) => {
        // 1. Günlük çalışma ve streak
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

        // 2. Bekleyen tekrarlar (vadesi geçmiş veya bugünkü)
        const [srCount] = await tx.execute<{ count: number }>(sql`
          select count(*)::int as "count"
          from sr_items
          where user_id = ${userId}
            and status = 'aktif'
            and next_review_date <= app_today()
        `);

        // 3. Çözülmemiş Yanlış Defteri maddeleri
        const [waCount] = await tx.execute<{ count: number }>(sql`
          select count(*)::int as "count"
          from wrong_answers
          where user_id = ${userId}
            and status = 'acik'
        `);

        // 4. Odaklanılması gereken / riskli konular (Vadesi geçmiş tekrar veya düşük başarı)
        const atRiskTopics = await tx.execute<{ id: string; label: string }>(sql`
          select
            si.id as "id",
            coalesce(s.name || ' · ' || t.name, wa.correct_reasoning, 'Tekrar maddesi') as "label"
          from sr_items si
          left join topics t on t.id = si.topic_id
          left join subjects s on s.id = t.subject_id
          left join wrong_answers wa on wa.id = si.wrong_answer_id
          where si.user_id = ${userId} and si.status = 'aktif' and si.next_review_date < app_today()
          order by si.next_review_date asc
          limit 3
        `);

        // 5. Bugünkü program görevleri
        const todayTasks = await tx.execute<{
          id: string;
          title: string;
          status: string;
          type: string;
        }>(sql`
          select
            t.id as "id",
            t.title as "title",
            t.status::text as "status",
            t.type::text as "type"
          from tasks t
          join program_days p on p.id = t.program_day_id
          where p.user_id = ${userId} and p.date = app_today()
          order by t.sort_order asc
          limit 5
        `);

        return {
          todayQuestions: metric?.totalQuestions ?? 0,
          todayStudyMinutes: metric?.studyMinutes ?? 0,
          streakDays: metric?.streak ?? 0,
          dueReviewsCount: srCount?.count ?? 0,
          unresolvedMistakesCount: waCount?.count ?? 0,
          atRiskTopics: atRiskTopics ?? [],
          todayTasks: todayTasks ?? [],
        };
      }),
    ]);

    return {
      threads,
      studyContext,
    };
  } catch (err) {
    console.error("[koc/data] getKocInitialData başarısız:", err instanceof Error ? err.message : err);
    return {
      threads: [],
      studyContext: null,
    };
  }
}
