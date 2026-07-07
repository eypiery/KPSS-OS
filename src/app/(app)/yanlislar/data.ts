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

export type SubjectOption = { id: string; name: string; color: string };
export type TopicOption = { id: string; subjectId: string; name: string };

export type WrongAnswerListItem = {
  id: string;
  subjectId: string;
  subjectName: string;
  topicId: string;
  topicName: string;
  source: string | null;
  difficulty: "kolay" | "orta" | "zor";
  mistakeReason: string;
  correctReasoning: string;
  tags: string[];
  status: "acik" | "cozuldu";
  consecutiveCorrect: number;
  photoPath: string | null;
};

export type YanlislarData = {
  items: WrongAnswerListItem[];
  subjects: SubjectOption[];
  topics: TopicOption[];
};

const EMPTY: YanlislarData = { items: [], subjects: [], topics: [] };

/** Bölüm 6.8/15.4 — Yanlış Defteri: tüm kayıtlar + filtre/ekleme seçenekleri (client-side filtre). */
export async function getYanlislarData(): Promise<YanlislarData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    return await withRlsDb(userId, async (tx) => {
      const subjects = await tx.execute<SubjectOption>(sql`
        select id as "id", name as "name", color as "color" from subjects
        where user_id = ${userId} order by sort_order
      `);

      const topics = await tx.execute<TopicOption>(sql`
        select id as "id", subject_id as "subjectId", name as "name" from topics
        where user_id = ${userId} order by sort_order
      `);

      const items = await tx.execute<WrongAnswerListItem>(sql`
        select
          wa.id as "id",
          wa.subject_id as "subjectId", s.name as "subjectName",
          wa.topic_id as "topicId", t.name as "topicName",
          wa.source as "source",
          wa.difficulty::text as "difficulty",
          wa.mistake_reason as "mistakeReason",
          wa.correct_reasoning as "correctReasoning",
          wa.tags as "tags",
          wa.status::text as "status",
          wa.consecutive_correct as "consecutiveCorrect",
          wa.photo_path as "photoPath"
        from wrong_answers wa
        join subjects s on s.id = wa.subject_id
        join topics t on t.id = wa.topic_id
        where wa.user_id = ${userId}
        order by wa.created_at desc
      `);

      return { items, subjects, topics };
    });
  } catch {
    return EMPTY;
  }
}
