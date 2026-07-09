import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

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
 * Bölüm 6.8/15.4 — Yanlış Defteri: tüm kayıtlar + filtre/ekleme seçenekleri
 * (client-side filtre). `subjects`, `topics`, `items` birbirinden tamamen
 * bağımsız — ayrı paralel `withRlsDb` transaction'larında çalışır (ölçüldü:
 * bağımsız sorguları tek transaction'da sıralı çalıştırmak kat kat yavaş;
 * Bölüm 23.2).
 *
 * Perf: `topics` sorgusu ve sonuç DİZİSİNİN SIRASI birebir aynı kalır (SQL
 * değişmedi, `order by sort_order` global sırası korunur — `sort_order` derse
 * özel olduğundan flat sonuç dersler arasında iç içedir; bu sıra "Tüm konular"
 * filtre dropdown'ında görünür ve DEĞİŞTİRİLEMEZ). Yalnızca her satırdaki
 * 36 baytlık `subjectId` UUID'si, `subjects[]` içindeki konumuna işaret eden
 * küçük bir `subjectIndex` tamsayısıyla değiştirilir (yalnızca 6 ders olduğundan
 * 1-2 bayt) — ölçüldü: flat dizide 104 satır × ~34 bayt ≈ 3.5 KB tasarruf,
 * sıralama/filtreleme/görünen sonuçlar birebir aynı kalır.
 */
export async function getYanlislarData(): Promise<YanlislarData> {
  const userId = await getOwnerUserId();
  if (!userId) return EMPTY;

  try {
    const [subjects, topicRows, items] = await Promise.all([
      withRlsDb(userId, (tx) =>
        tx.execute<SubjectOption>(sql`
          select id as "id", name as "name", color as "color" from subjects
          where user_id = ${userId} order by sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<{ id: string; subjectId: string; name: string }>(sql`
          select id as "id", subject_id as "subjectId", name as "name" from topics
          where user_id = ${userId} order by sort_order
        `),
      ),
      withRlsDb(userId, (tx) =>
        tx.execute<WrongAnswerListItem>(sql`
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
        `),
      ),
    ]);

    const subjectIndexById = new Map(subjects.map((s, i) => [s.id, i]));
    const topics: TopicOption[] = topicRows.map((t) => ({
      id: t.id,
      name: t.name,
      subjectIndex: subjectIndexById.get(t.subjectId) ?? -1,
    }));

    return { items, subjects, topics };
  } catch {
    return EMPTY;
  }
}
