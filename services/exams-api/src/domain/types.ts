/**
 * @fileoverview Domain types and repository interfaces for Practice Exams service.
 */

import type {
  CreateExamRequest,
  ExamDto,
  ExamListResponse,
  UpdateExamRequest,
} from "@kpss/contracts";

export interface IExamsRepository {
  createExam(userId: string, data: CreateExamRequest): Promise<{ id: string }>;
  getExamById(userId: string, id: string): Promise<ExamDto | null>;
  listExams(
    userId: string,
    options?: { limit?: number; offset?: number },
  ): Promise<ExamListResponse>;
  updateExam(userId: string, id: string, data: UpdateExamRequest): Promise<boolean>;
  deleteExam(userId: string, id: string): Promise<boolean>;
}
