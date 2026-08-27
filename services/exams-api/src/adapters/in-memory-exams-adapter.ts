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
  UpdateExamRequest,
} from "@kpss/contracts";
import type { IExamsRepository } from "../domain/types.js";
import { calculateNet } from "../domain/net-calculator.js";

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
  subjectResults: ExamSubjectResultDto[];
  topicResults: ExamTopicResultDto[];
}

export class InMemoryExamsRepository implements IExamsRepository {
  private exams = new Map<string, StoredExam>();

  async createExam(userId: string, data: CreateExamRequest): Promise<{ id: string }> {
    const id = randomUUID();
    const now = new Date().toISOString();
    const date = data.date || now.slice(0, 10);

    const subjectResults: ExamSubjectResultDto[] = data.subjectResults.map((r) => ({
      subjectId: r.subjectId,
      correct: r.correct,
      wrong: r.wrong,
      blank: r.blank,
      net: calculateNet(r.correct, r.wrong),
    }));

    const topicResults: ExamTopicResultDto[] = (data.topicResults ?? []).map((r) => ({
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
      subjectResults: exam.subjectResults.map((s) => ({ ...s })),
      topicResults: exam.topicResults.map((t) => ({ ...t })),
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

    const subjectResults: ExamSubjectResultDto[] = data.subjectResults.map((r) => ({
      subjectId: r.subjectId,
      correct: r.correct,
      wrong: r.wrong,
      blank: r.blank,
      net: calculateNet(r.correct, r.wrong),
    }));

    const topicResults: ExamTopicResultDto[] = (data.topicResults ?? []).map((r) => ({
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

  public clear(): void {
    this.exams.clear();
  }
}

export function createInMemoryExamsRepository(): InMemoryExamsRepository {
  return new InMemoryExamsRepository();
}
