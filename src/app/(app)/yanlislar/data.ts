import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type SubjectOption = { id: string; name: string; color: string };
/** `subjectIndex`: `subjects[]` içindeki konum — bkz. `getYanlislarData` perf notu. */
export type TopicOption = { id: string; name: string; subjectIndex: number };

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

/**
 * PROGRESS-CUTOVER-A: Yanlış Defteri reads wrong answers through Progress API.
 * Subject and topic taxonomy metadata continue from canonical content/taxonomy tables.
 */
export async function getYanlislarData(): Promise<YanlislarData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    const token = await getAuthenticatedUserToken();

    const [subjects, topicRows, progressRes] = await Promise.all([
      withRlsDb(userId, (tx) =>
        tx.execute<SubjectOption>(sql`
          select id as "id", name as "name", color as "color" from subjects
          order by sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ id: string; subjectId: string; name: string }>(sql`
          select id as "id", subject_id as "subjectId", name as "name" from topics
          order by sort_order
        `),
      ),
      token ? progressServiceClient.listWrongAnswers(token) : Promise.resolve(null),
    ]);

    const subjectIndexById = new Map(subjects.map((s, i) => [s.id, i]));
    const subjectNameById = new Map(subjects.map((s) => [s.id, s.name]));
    const topicNameById = new Map(topicRows.map((t) => [t.id, t.name]));

    const topics: TopicOption[] = topicRows.map((t) => ({
      id: t.id,
      name: t.name,
      subjectIndex: subjectIndexById.get(t.subjectId) ?? -1,
    }));

    let items: WrongAnswerListItem[] = [];

    if (progressRes?.items) {
      items = progressRes.items.map((wa) => ({
        id: wa.id,
        subjectId: wa.subjectId,
        subjectName: subjectNameById.get(wa.subjectId) ?? "Ders",
        topicId: wa.topicId,
        topicName: topicNameById.get(wa.topicId) ?? "Konu",
        source: wa.source ?? null,
        difficulty: wa.difficulty,
        mistakeReason: wa.mistakeReason,
        correctReasoning: wa.correctReasoning,
        tags: wa.tags,
        status: wa.status === "cozuldu" ? "cozuldu" : "acik",
        consecutiveCorrect: wa.consecutiveCorrect,
        photoPath: wa.photoPath ?? null,
      }));
    }

    return { items, subjects, topics };
  } catch {
    return EMPTY;
  }
}
