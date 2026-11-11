/**
 * @fileoverview Domain types and repository interfaces for Practice Exams service.
 */

import type {
  AssessmentExamSnapshotRequest,
  AssessmentExamSnapshotResponse,
  CreateExamRequest,
  ExamDto,
  ExamListResponse,
  ExamsAiContextDto,
  ExamsBackupDto,
  ExamsImportRequest,
  ExamsImportResponse,
  ExamsTrendInputsResponse,
  UpdateExamRequest,
  CausalWriteRecorder,
  LearnerHomeSourceName,
} from "@kpss/contracts";
import type { ExamsEventContext } from "../events/event-write-context.js";

/**
 * W4-R — the read-api source (`projection_checkpoints.source_name`) of the learner exams stream: the `stream` an exams
 * command reports in its additive `causal` response field.
 */
export const EXAMS_CAUSAL_STREAM = "assessment.exams" satisfies LearnerHomeSourceName;

/**
 * W4-M — transport-neutral options of an exams WRITE: the ingress lineage its `assessment.exam.changed` events are
 * stamped with. When absent the write is its own root operation. The repository never sees headers / a RequestContext.
 */
export interface ExamsMutationOptions {
  eventContext?: ExamsEventContext | null;
  /**
   * W4-R — receives the stream position of the `assessment.exam.changed` events the write's transaction committed (the
   * route reports the last one as `causal`). Only the commands of W4-R record into it.
   */
  causal?: CausalWriteRecorder;
}

/**
 * W4-M — the Exams-owned SOURCE SNAPSHOT of one learner's live exams (`assessment.getExamSnapshot` v1;
 * PLATFORM_ARCHITECTURE §R10). Optional capability: only the durable PostgreSQL adapter can provide a consistent
 * snapshot + learner stream sequence, so the in-memory adapter does not.
 *
 * Throws `ExamSnapshotStaleError` / `ExamSnapshotInvalidCursorError` (typed domain outcomes; the transport maps them).
 */
export interface IExamSnapshotSource {
  getExamSnapshot(request: AssessmentExamSnapshotRequest): Promise<AssessmentExamSnapshotResponse>;
}

export interface IExamsRepository {
  createExam(userId: string, data: CreateExamRequest, options?: ExamsMutationOptions): Promise<{ id: string }>;
  getExamById(userId: string, id: string): Promise<ExamDto | null>;
  listExams(
    userId: string,
    options?: { limit?: number; offset?: number },
  ): Promise<ExamListResponse>;
  updateExam(userId: string, id: string, data: UpdateExamRequest, options?: ExamsMutationOptions): Promise<boolean>;
  deleteExam(userId: string, id: string, options?: ExamsMutationOptions): Promise<boolean>;

  // ---- EXAMS-RESIDUAL-SERVICE-SEAM-A ----
  /** Full user-owned backup slice (exams + subject + topic results), ids preserved. */
  exportBackup(userId: string): Promise<ExamsBackupDto>;
  /**
   * Restore all three Exams-owned tables inside ONE Exams-DB transaction. Ownership
   * is bound to `userId` (verified JWT sub); any backup-supplied userId is ignored.
   * An invalid row rolls the entire Exams slice back.
   */
  importBackup(userId: string, data: ExamsImportRequest, options?: ExamsMutationOptions): Promise<ExamsImportResponse>;
  /** Nightly-cron R2/R3 (`evaluateExamTrendRule`) inputs — `genel_deneme` only. */
  getCronTrendInputs(userId: string): Promise<ExamsTrendInputsResponse>;
  /** AI Coach context — recent exams (all types), newest first. */
  getAiContext(userId: string, limit: number): Promise<ExamsAiContextDto>;
}
