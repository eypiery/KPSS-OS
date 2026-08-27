import "server-only";
import { sql } from "drizzle-orm";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";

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

/**
 * EXAMS-CUTOVER-A: Deneme Merkezi listesi: Standalone Exams API -> Exams PostgreSQL.
 * Subject taxonomy is enriched via canonical Content domain.
 */
export async function getDenemelerData(): Promise<{ exams: ExamListItem[]; subjects: SubjectOption[] }> {
  const userId = await getOwnerUserId();
  const token = await getAuthenticatedUserToken();
  if (!userId || !token) return { exams: [], subjects: [] };

  try {
    const [examResponse, subjects] = await Promise.all([
      examsServiceClient.listExams(token, { limit: 100 }),
      withRlsDb(userId, async (tx) => {
        return await tx.execute<SubjectOption>(sql`
          select id as "id", name as "name", color as "color" from subjects
          order by sort_order
        `);
      }),
    ]);

    const subjectMap = new Map<string, SubjectOption>(subjects.map((s) => [s.id, s]));

    const exams: ExamListItem[] = (examResponse?.items ?? []).map((e) => {
      return {
        id: e.id,
        date: e.date,
        name: e.name,
        type: e.type,
        totalNet: e.totalNet,
        subjectNets: e.subjectNets.map((sn) => {
          const subj = subjectMap.get(sn.subjectId);
          return {
            subjectName: subj?.name ?? sn.subjectId,
            color: subj?.color ?? "#64748b",
            net: sn.net,
          };
        }),
      };
    });

    return { exams, subjects };
  } catch {
    return { exams: [], subjects: [] };
  }
}

/** Ekleme/düzenleme formu için ders + konu seçenekleri (Content domain). */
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

/**
 * EXAMS-CUTOVER-A: Düzenleme formunu doldurmak için tek bir denemenin tüm alt satırlarıyla okunması.
 * Routed through Standalone Exams API -> Exams PostgreSQL.
 */
export async function getExamForEdit(examId: string): Promise<ExamForEdit | null> {
  const token = await getAuthenticatedUserToken();
  if (!token) return null;

  try {
    const exam = await examsServiceClient.getExam(token, examId);
    if (!exam) return null;

    return {
      id: exam.id,
      date: exam.date,
      name: exam.name,
      publisher: exam.publisher,
      type: exam.type,
      durationMin: exam.durationMin,
      note: exam.note,
      subjectResults: exam.subjectResults.map((s) => ({
        subjectId: s.subjectId,
        correct: s.correct,
        wrong: s.wrong,
        blank: s.blank,
      })),
      topicResults: exam.topicResults.map((t) => ({
        topicId: t.topicId,
        correctCount: t.correctCount,
        wrongCount: t.wrongCount,
      })),
    };
  } catch {
    return null;
  }
}
