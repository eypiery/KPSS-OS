import "server-only";
import { CANONICAL_SUBJECTS, CANONICAL_TOPICS } from "@kpss/curriculum";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import { trtToday } from "@/lib/trt-date";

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
 * CORE-STATIC-RUNTIME-DECOUPLE-A: Subject taxonomy from canonical @kpss/curriculum package.
 */
export async function getDenemelerData(): Promise<{ exams: ExamListItem[]; subjects: SubjectOption[] }> {
  const userId = await getOwnerUserId();
  const token = await getAuthenticatedUserToken();
  if (!userId || !token) return { exams: [], subjects: [] };

  try {
    const examResponse = await examsServiceClient.listExams(token, { limit: 100 });

    const subjects: SubjectOption[] = CANONICAL_SUBJECTS.map((s) => ({
      id: s.key,
      name: s.name,
      color: s.color,
    }));

    const subjectMap = new Map<string, SubjectOption>();
    for (const s of subjects) {
      subjectMap.set(s.id, s);
      subjectMap.set(s.name, s);
    }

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

  const subjects: SubjectOption[] = CANONICAL_SUBJECTS.map((s) => ({
    id: s.key,
    name: s.name,
    color: s.color,
  }));

  const topics: TopicOption[] = CANONICAL_TOPICS.map((t) => ({
    id: t.key,
    subjectId: t.subjectKey,
    name: t.name,
  }));

  const today = trtToday();

  return { subjects, topics, today };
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
