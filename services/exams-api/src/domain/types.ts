/**
 * @fileoverview Domain types and repository interfaces for Practice Exams service.
 */

import type {
  CreateExamRequest,
  ExamDto,
  ExamListResponse,
  ExamsAiContextDto,
  ExamsBackupDto,
  ExamsImportRequest,
  ExamsImportResponse,
  ExamsTrendInputsResponse,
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

  // ---- EXAMS-RESIDUAL-SERVICE-SEAM-A ----
  /** Full user-owned backup slice (exams + subject + topic results), ids preserved. */
  exportBackup(userId: string): Promise<ExamsBackupDto>;
  /**
   * Restore all three Exams-owned tables inside ONE Exams-DB transaction. Ownership
   * is bound to `userId` (verified JWT sub); any backup-supplied userId is ignored.
   * An invalid row rolls the entire Exams slice back.
   */
  importBackup(userId: string, data: ExamsImportRequest): Promise<ExamsImportResponse>;
  /** Nightly-cron R2/R3 (`evaluateExamTrendRule`) inputs — `genel_deneme` only. */
  getCronTrendInputs(userId: string): Promise<ExamsTrendInputsResponse>;
  /** AI Coach context — recent exams (all types), newest first. */
  getAiContext(userId: string, limit: number): Promise<ExamsAiContextDto>;
}
