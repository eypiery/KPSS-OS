import "server-only";
import { CANONICAL_SUBJECTS, CANONICAL_TOPICS } from "@kpss/curriculum";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";

async function getOwnerUserId(): Promise<string | null> {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export type SubjectComparisonRow = {
  subjectId: string;
  subjectName: string;
  color: string;
  correct: number;
  wrong: number;
  blank: number;
  net: number;
  previousNet: number | null;
  targetNet: number | null;
};

export type TopicHeatRow = {
  topicId: string;
  topicName: string;
  subjectName: string;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  normalizedPct: number | null;
};

export type ExamAnalysis = {
  id: string;
  date: string;
  name: string;
  type: string;
  durationMin: number | null;
  totalQuestions: number;
  totalNet: number;
  previousTotalNet: number | null;
  targetNetTotal: number | null;
  subjectRows: SubjectComparisonRow[];
  topicRows: TopicHeatRow[];
};

/**
 * EXAMS-CUTOVER-A: Deneme Analizi: raw exam data from Standalone Exams API -> Exams PostgreSQL.
 * Settings (target net) from Standalone Settings API.
 * CORE-STATIC-RUNTIME-DECOUPLE-A: Subject/topic taxonomy from canonical @kpss/curriculum package.
 */
export async function getExamAnalysis(examId: string): Promise<ExamAnalysis | null> {
  const userId = await getOwnerUserId();
  const token = await getAuthenticatedUserToken();
  if (!userId || !token) return null;

  try {
    const exam = await examsServiceClient.getExam(token, examId);
    if (!exam) return null;

    const [examList, userSettings] = await Promise.all([
      examsServiceClient.listExams(token, { limit: 100 }),
      settingsServiceClient.getSettings(token),
    ]);

    const subjects = CANONICAL_SUBJECTS.map((s) => ({
      id: s.key,
      name: s.name,
      color: s.color,
      sortOrder: s.sortOrder,
    }));

    const topics = CANONICAL_TOPICS.map((t) => ({
      id: t.key,
      name: t.name,
      subjectId: t.subjectKey,
      sortOrder: t.sortOrder,
    }));

    // Find previous exam chronologically
    const items = examList?.items ?? [];
    const currentIndex = items.findIndex((e) => e.id === examId);
    let prevExamDetails = null;
    if (currentIndex >= 0 && currentIndex + 1 < items.length) {
      prevExamDetails = await examsServiceClient.getExam(token, items[currentIndex + 1].id);
    }

    const prevBySubject = new Map(prevExamDetails?.subjectResults.map((r) => [r.subjectId, r.net]) ?? []);
    const targetNets = userSettings?.targetNets ?? {};

    const subjectMap = new Map<string, { id: string; name: string; color: string; sortOrder: number }>();
    for (const s of subjects) {
      subjectMap.set(s.id, s);
      subjectMap.set(s.name, s);
    }

    const topicMap = new Map<string, { id: string; name: string; subjectId: string; sortOrder: number }>();
    for (const t of topics) {
      topicMap.set(t.id, t);
      topicMap.set(t.name, t);
    }

    const subjectRows: SubjectComparisonRow[] = exam.subjectResults.map((esr) => {
      const s = subjectMap.get(esr.subjectId);
      return {
        subjectId: esr.subjectId,
        subjectName: s?.name ?? esr.subjectId,
        color: s?.color ?? "#64748b",
        correct: esr.correct,
        wrong: esr.wrong,
        blank: esr.blank,
        net: esr.net,
        previousNet: prevBySubject.get(esr.subjectId) ?? null,
        targetNet: targetNets[esr.subjectId] !== undefined ? Number(targetNets[esr.subjectId]) : null,
      };
    });

    const topicRows: TopicHeatRow[] = exam.topicResults.map((etr) => {
      const t = topicMap.get(etr.topicId);
      const s = t ? subjectMap.get(t.subjectId) : null;
      const answered = etr.correctCount + etr.wrongCount;
      return {
        topicId: etr.topicId,
        topicName: t?.name ?? etr.topicId,
        subjectName: s?.name ?? "",
        correctCount: etr.correctCount,
        wrongCount: etr.wrongCount,
        blankCount: etr.blankCount,
        normalizedPct: answered > 0 ? (100 * etr.correctCount) / answered : null,
      };
    });

    const totalNet = subjectRows.reduce((sum, r) => sum + r.net, 0);
    const previousTotalNet = prevExamDetails
      ? prevExamDetails.subjectResults.reduce((sum, r) => sum + r.net, 0)
      : null;

    return {
      id: exam.id,
      date: exam.date,
      name: exam.name,
      type: exam.type,
      durationMin: exam.durationMin,
      totalQuestions: exam.totalQuestions,
      totalNet,
      previousTotalNet,
      targetNetTotal: userSettings?.targetNetTotal ?? null,
      subjectRows,
      topicRows,
    };
  } catch {
    return null;
  }
}
