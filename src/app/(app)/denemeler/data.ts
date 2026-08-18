import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type SubjectOption = { id: string; name: string; color: string };
export type TopicOption = { id: string; subjectId: string; name: string };

export type ExamListItem = {
  id: string;
  date: string;
  name: string;
  type: string;
  totalNet: number;
  subjectNets: { subjectName: string; color: string; net: number }[];
};

/** Bölüm 6.9/15.5 — Deneme Merkezi listesi: tarih, ad, tip, toplam net, mini ders kırılımı. */
export async function getDenemelerData(): Promise<{ exams: ExamListItem[]; subjects: SubjectOption[] }> {
  const userId = await getOwnerUserId();
  if (!userId) return { exams: [], subjects: [] };

  try {
    return await withRlsDb(userId, async (tx) => {
      const rows = await tx.execute<{
        examId: string;
        date: string;
        name: string;
        type: string;
        subjectName: string;
        color: string;
        net: number;
      }>(sql`
        select
          e.id as "examId", e.date::text as "date", e.name as "name", e.type::text as "type",
          s.name as "subjectName", s.color as "color", esr.net::float as "net"
        from exams e
        join exam_subject_results esr on esr.exam_id = e.id
        join subjects s on s.id = esr.subject_id
        where e.user_id = ${userId}
        order by e.date desc, e.created_at desc, s.sort_order asc
      `);

      const subjects = await tx.execute<SubjectOption>(sql`
        select id as "id", name as "name", color as "color" from subjects
        order by sort_order
      `);

      const byExam = new Map<string, ExamListItem>();
      for (const row of rows) {
        let entry = byExam.get(row.examId);
        if (!entry) {
          entry = { id: row.examId, date: row.date, name: row.name, type: row.type, totalNet: 0, subjectNets: [] };
          byExam.set(row.examId, entry);
        }
        entry.totalNet += row.net;
        entry.subjectNets.push({ subjectName: row.subjectName, color: row.color, net: row.net });
      }

      return { exams: [...byExam.values()], subjects };
    });
  } catch {
    return { exams: [], subjects: [] };
  }
}

/** Ekleme/düzenleme formu için ders + konu seçenekleri (Yanlış Defteri/Quick Log ile aynı desen). */
export async function getExamFormOptions(): Promise<{
  subjects: SubjectOption[];
  topics: TopicOption[];
  today: string;
}> {
  const userId = await getOwnerUserId();
  if (!userId) return { subjects: [], topics: [], today: "" };

  try {
    return await withRlsDb(userId, async (tx) => {
      const subjects = await tx.execute<SubjectOption>(sql`
        select id as "id", name as "name", color as "color" from subjects
        order by sort_order
      `);
      const topics = await tx.execute<TopicOption>(sql`
        select id as "id", subject_id as "subjectId", name as "name" from topics
        order by sort_order
      `);
      const [{ today }] = await tx.execute<{ today: string }>(sql`select app_today()::text as today`);
      return { subjects, topics, today };
    });
  } catch {
    return { subjects: [], topics: [], today: "" };
  }
}

export type ExamForEdit = {
  id: string;
  date: string;
  name: string;
  publisher: string | null;
  type: string;
  durationMin: number | null;
  note: string | null;
  subjectResults: { subjectId: string; correct: number; wrong: number; blank: number }[];
  topicResults: { topicId: string; correctCount: number; wrongCount: number }[];
};

/** Düzenleme formunu doldurmak için tek bir denemenin tüm alt satırlarıyla okunması. */
export async function getExamForEdit(examId: string): Promise<ExamForEdit | null> {
  const userId = await getOwnerUserId();
  if (!userId) return null;

  try {
    return await withRlsDb(userId, async (tx) => {
      const [exam] = await tx.execute<{
        id: string;
        date: string;
        name: string;
        publisher: string | null;
        type: string;
        durationMin: number | null;
        note: string | null;
      }>(sql`
        select id as "id", date::text as "date", name as "name", publisher as "publisher",
               type::text as "type", duration_min as "durationMin", note as "note"
        from exams where id = ${examId} and user_id = ${userId}
      `);
      if (!exam) return null;

      const subjectResults = await tx.execute<{ subjectId: string; correct: number; wrong: number; blank: number }>(
        // Wave 2 C-10 (AUTHZ-03) — `exam_id` tek başına sahiplik ifade etmez;
        // açık `user_id` predikatı eklendi (RLS ikinci hat olarak kalır).
        sql`select subject_id as "subjectId", correct as "correct", wrong as "wrong", blank as "blank"
            from exam_subject_results where exam_id = ${examId} and user_id = ${userId}`,
      );
      const topicResults = await tx.execute<{ topicId: string; correctCount: number; wrongCount: number }>(
        sql`select topic_id as "topicId", correct_count as "correctCount", wrong_count as "wrongCount"
            from exam_topic_results where exam_id = ${examId} and user_id = ${userId}`,
      );

      return { ...exam, subjectResults, topicResults };
    });
  } catch {
    return null;
  }
}
