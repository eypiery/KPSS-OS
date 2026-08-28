import "server-only";
import { CANONICAL_SUBJECTS, CANONICAL_TOPICS } from "@kpss/curriculum";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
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
 * CORE-STATIC-RUNTIME-DECOUPLE-A: Subject and topic taxonomy from canonical @kpss/curriculum package.
 */
export async function getYanlislarData(): Promise<YanlislarData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    const token = await getAuthenticatedUserToken();

    const progressRes = token ? await progressServiceClient.listWrongAnswers(token) : null;

    const subjects: SubjectOption[] = CANONICAL_SUBJECTS.map((s) => ({
      id: s.key,
      name: s.name,
      color: s.color,
    }));

    const subjectIndexById = new Map<string, number>();
    const subjectNameById = new Map<string, string>();
    subjects.forEach((s, i) => {
      subjectIndexById.set(s.id, i);
      subjectIndexById.set(s.name, i);
      subjectNameById.set(s.id, s.name);
      subjectNameById.set(s.name, s.name);
    });

    const topicNameById = new Map<string, string>();
    const topics: TopicOption[] = CANONICAL_TOPICS.map((t) => {
      topicNameById.set(t.key, t.name);
      topicNameById.set(t.name, t.name);
      return {
        id: t.key,
        name: t.name,
        subjectIndex: subjectIndexById.get(t.subjectKey) ?? -1,
      };
    });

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
