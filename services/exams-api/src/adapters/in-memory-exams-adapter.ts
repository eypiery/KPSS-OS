/**
 * @fileoverview In-Memory Practice Exams Repository Adapter for testing and hermetic test isolation.
 */

import { randomUUID } from "node:crypto";
import type {
  CreateExamRequest,
  ExamDto,
  ExamListResponse,
  ExamSubjectResultDto,
  ExamTopicResultDto,
  ExamSummaryDto,
  ExamsAiContextDto,
  ExamsBackupDto,
  ExamsImportRequest,
  ExamsImportResponse,
  ExamsTrendInputsResponse,
  UpdateExamRequest,
} from "@kpss/contracts";
import type { IExamsRepository } from "../domain/types.js";
import { calculateNet } from "../domain/net-calculator.js";

type StoredSubjectResult = ExamSubjectResultDto & { id: string; createdAt: string; updatedAt: string };
type StoredTopicResult = ExamTopicResultDto & { id: string; createdAt: string; updatedAt: string };

interface StoredExam {
  id: string;
  userId: string;
  date: string;
  name: string;
  publisher: string | null;
  type: CreateExamRequest["type"];
  durationMin: number | null;
  totalQuestions: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  subjectResults: StoredSubjectResult[];
  topicResults: StoredTopicResult[];
}

export class InMemoryExamsRepository implements IExamsRepository {
  private exams = new Map<string, StoredExam>();

  async createExam(userId: string, data: CreateExamRequest): Promise<{ id: string }> {
    const id = randomUUID();
    const now = new Date().toISOString();
    const date = data.date || now.slice(0, 10);

    const subjectResults: StoredSubjectResult[] = data.subjectResults.map((r) => ({
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      subjectId: r.subjectId,
      correct: r.correct,
      wrong: r.wrong,
      blank: r.blank,
      net: calculateNet(r.correct, r.wrong),
    }));

    const topicResults: StoredTopicResult[] = (data.topicResults ?? []).map((r) => ({
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      topicId: r.topicId,
      correctCount: r.correctCount,
      wrongCount: r.wrongCount,
      blankCount: r.blankCount ?? 0,
    }));

    const exam: StoredExam = {
      id,
      userId,
      date,
      name: data.name,
      publisher: data.publisher ?? null,
      type: data.type,
      durationMin: data.durationMin ?? null,
      totalQuestions: data.totalQuestions,
      note: data.note ?? null,
      createdAt: now,
      updatedAt: now,
      subjectResults,
      topicResults,
    };

    this.exams.set(id, exam);
    return { id };
  }

  async getExamById(userId: string, id: string): Promise<ExamDto | null> {
    const exam = this.exams.get(id);
    if (!exam || exam.userId !== userId) {
      return null;
    }

    return {
      id: exam.id,
      userId: exam.userId,
      date: exam.date,
      name: exam.name,
      publisher: exam.publisher,
      type: exam.type,
      durationMin: exam.durationMin,
      totalQuestions: exam.totalQuestions,
      note: exam.note,
      createdAt: exam.createdAt,
      updatedAt: exam.updatedAt,
      subjectResults: exam.subjectResults.map((s) => ({
        subjectId: s.subjectId,
        correct: s.correct,
        wrong: s.wrong,
        blank: s.blank,
        net: s.net,
      })),
      topicResults: exam.topicResults.map((t) => ({
        topicId: t.topicId,
        correctCount: t.correctCount,
        wrongCount: t.wrongCount,
        blankCount: t.blankCount,
      })),
    };
  }

  async listExams(
    userId: string,
    options?: { limit?: number; offset?: number },
  ): Promise<ExamListResponse> {
    const userExams = Array.from(this.exams.values())
      .filter((e) => e.userId === userId)
      .sort((a, b) => {
        const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
        if (dateDiff !== 0) return dateDiff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    const totalCount = userExams.length;
    const offset = options?.offset ?? 0;
    const limit = options?.limit ?? 50;
    const paginated = userExams.slice(offset, offset + limit);

    const items: ExamSummaryDto[] = paginated.map((e) => {
      const totalNet = e.subjectResults.reduce((sum, s) => sum + s.net, 0);
      return {
        id: e.id,
        userId: e.userId,
        date: e.date,
        name: e.name,
        type: e.type,
        totalNet,
        subjectNets: e.subjectResults.map((s) => ({
          subjectId: s.subjectId,
          net: s.net,
        })),
      };
    });

    return { items, totalCount };
  }

  async updateExam(userId: string, id: string, data: UpdateExamRequest): Promise<boolean> {
    const exam = this.exams.get(id);
    if (!exam || exam.userId !== userId) {
      return false;
    }

    const now = new Date().toISOString();
    const date = data.date || exam.date;

    const subjectResults: StoredSubjectResult[] = data.subjectResults.map((r) => ({
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      subjectId: r.subjectId,
      correct: r.correct,
      wrong: r.wrong,
      blank: r.blank,
      net: calculateNet(r.correct, r.wrong),
    }));

    const topicResults: StoredTopicResult[] = (data.topicResults ?? []).map((r) => ({
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      topicId: r.topicId,
      correctCount: r.correctCount,
      wrongCount: r.wrongCount,
      blankCount: r.blankCount ?? 0,
    }));

    const updated: StoredExam = {
      ...exam,
      date,
      name: data.name,
      publisher: data.publisher !== undefined ? data.publisher : exam.publisher,
      type: data.type,
      durationMin: data.durationMin !== undefined ? data.durationMin : exam.durationMin,
      totalQuestions: data.totalQuestions,
      note: data.note !== undefined ? data.note : exam.note,
      updatedAt: now,
      subjectResults,
      topicResults,
    };

    this.exams.set(id, updated);
    return true;
  }

  async deleteExam(userId: string, id: string): Promise<boolean> {
    const exam = this.exams.get(id);
    if (!exam || exam.userId !== userId) {
      return false;
    }
    return this.exams.delete(id);
  }

  // ==========================================================================
  // EXAMS-RESIDUAL-SERVICE-SEAM-A
  // ==========================================================================

  private sortedUserExams(userId: string): StoredExam[] {
    return Array.from(this.exams.values())
      .filter((e) => e.userId === userId)
      .sort((a, b) => {
        const d = new Date(b.date).getTime() - new Date(a.date).getTime();
        return d !== 0 ? d : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }

  async exportBackup(userId: string): Promise<ExamsBackupDto> {
    const userExams = Array.from(this.exams.values()).filter((e) => e.userId === userId);
    return {
      userId,
      exportedAt: new Date().toISOString(),
      exams: userExams.map((e) => ({
        id: e.id,
        userId,
        date: e.date,
        name: e.name,
        publisher: e.publisher,
        type: e.type,
        durationMin: e.durationMin,
        totalQuestions: e.totalQuestions,
        note: e.note,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
      })),
      examSubjectResults: userExams.flatMap((e) =>
        e.subjectResults.map((s) => ({
          id: s.id,
          userId,
          examId: e.id,
          subjectId: s.subjectId,
          correct: s.correct,
          wrong: s.wrong,
          blank: s.blank,
          net: s.net,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        })),
      ),
      examTopicResults: userExams.flatMap((e) =>
        e.topicResults.map((t) => ({
          id: t.id,
          userId,
          examId: e.id,
          topicId: t.topicId,
          correctCount: t.correctCount,
          wrongCount: t.wrongCount,
          blankCount: t.blankCount,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
        })),
      ),
    };
  }

  async importBackup(userId: string, data: ExamsImportRequest): Promise<ExamsImportResponse> {
    const exams = data.exams ?? [];
    const subjectResults = data.examSubjectResults ?? [];
    const topicResults = data.examTopicResults ?? [];

    for (const e of exams) {
      if (!e.id || !e.name || !(e.totalQuestions > 0)) {
        throw new Error("Geçersiz deneme satırı (import geri alındı).");
      }
    }

    for (const [k, e] of this.exams) {
      if (e.userId === userId) this.exams.delete(k);
    }

    const subjectByExam = new Map<string, typeof subjectResults>();
    for (const s of subjectResults) {
      const list = subjectByExam.get(s.examId) ?? [];
      list.push(s);
      subjectByExam.set(s.examId, list);
    }
    const topicByExam = new Map<string, typeof topicResults>();
    for (const t of topicResults) {
      const list = topicByExam.get(t.examId) ?? [];
      list.push(t);
      topicByExam.set(t.examId, list);
    }

    const nowIso = new Date().toISOString();
    for (const e of exams) {
      this.exams.set(e.id, {
        id: e.id,
        userId,
        date: e.date,
        name: e.name,
        publisher: e.publisher ?? null,
        type: e.type,
        durationMin: e.durationMin ?? null,
        totalQuestions: e.totalQuestions,
        note: e.note ?? null,
        createdAt: e.createdAt ?? nowIso,
        updatedAt: e.updatedAt ?? nowIso,
        subjectResults: (subjectByExam.get(e.id) ?? []).map((s) => ({
          id: s.id,
          createdAt: s.createdAt ?? nowIso,
          updatedAt: s.updatedAt ?? nowIso,
          subjectId: s.subjectId,
          correct: s.correct,
          wrong: s.wrong,
          blank: s.blank,
          net: calculateNet(s.correct, s.wrong),
        })),
        topicResults: (topicByExam.get(e.id) ?? []).map((t) => ({
          id: t.id,
          createdAt: t.createdAt ?? nowIso,
          updatedAt: t.updatedAt ?? nowIso,
          topicId: t.topicId,
          correctCount: t.correctCount,
          wrongCount: t.wrongCount,
          blankCount: t.blankCount,
        })),
      });
    }

    return {
      success: true,
      counts: {
        exams: exams.length,
        examSubjectResults: subjectResults.length,
        examTopicResults: topicResults.length,
      },
    };
  }

  async getCronTrendInputs(userId: string): Promise<ExamsTrendInputsResponse> {
    const genelDeneme = this.sortedUserExams(userId).filter((e) => e.type === "genel_deneme");

    const bySubject = new Map<string, { net: number; examId: string }[]>();
    for (const e of genelDeneme) {
      for (const s of e.subjectResults) {
        const list = bySubject.get(s.subjectId) ?? [];
        list.push({ net: s.net, examId: e.id });
        bySubject.set(s.subjectId, list);
      }
    }

    const subjects: ExamsTrendInputsResponse["subjects"] = [];
    for (const [subjectId, list] of bySubject) {
      if (list.length < 3) continue;
      const latestThree = list.slice(0, 3); // newest first
      subjects.push({
        subjectId,
        lastThreeNetsChronological: [...latestThree].reverse().map((r) => r.net),
        latestExamId: latestThree[0].examId,
      });
    }
    return { subjects };
  }

  async getAiContext(userId: string, limit: number): Promise<ExamsAiContextDto> {
    const bounded = Math.max(1, Math.min(50, limit));
    return {
      recentExams: this.sortedUserExams(userId)
        .slice(0, bounded)
        .map((e) => ({
          name: e.name,
          date: e.date,
          totalNet: Number(e.subjectResults.reduce((sum, s) => sum + s.net, 0).toFixed(2)),
          durationMin: e.durationMin,
        })),
    };
  }

  public clearUser(userId: string): void {
    for (const [id, exam] of this.exams.entries()) {
      if (exam.userId === userId) {
        this.exams.delete(id);
      }
    }
  }

  public clear(): void {
    this.exams.clear();
  }
}

export function createInMemoryExamsRepository(): InMemoryExamsRepository {
  return new InMemoryExamsRepository();
}
