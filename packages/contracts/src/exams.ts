/**
 * @fileoverview Domain Data Transfer Objects (DTOs) for Standalone Practice Exams Service.
 * Defines contracts for practice exam CRUD, subject & topic result breakdowns, and net score calculations.
 */

// ============================================================================
// EXAM TYPES & ENTITIES
// ============================================================================

export type ExamTypeDto = "genel_deneme" | "gy_brans" | "gk_brans" | "konu_denemesi";

export interface ExamSubjectResultDto {
  subjectId: string;
  correct: number;
  wrong: number;
  blank: number;
  net: number;
}

export interface ExamTopicResultDto {
  topicId: string;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
}

export interface ExamDto {
  id: string;
  userId: string;
  date: string;
  name: string;
  publisher: string | null;
  type: ExamTypeDto;
  durationMin: number | null;
  totalQuestions: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  subjectResults: ExamSubjectResultDto[];
  topicResults: ExamTopicResultDto[];
}

export interface ExamSummaryDto {
  id: string;
  userId: string;
  date: string;
  name: string;
  type: ExamTypeDto;
  totalNet: number;
  subjectNets: {
    subjectId: string;
    net: number;
  }[];
}

// ============================================================================
// REQUEST & RESPONSE CONTRACTS
// ============================================================================

export interface SubjectResultInput {
  subjectId: string;
  correct: number;
  wrong: number;
  blank: number;
}

export interface TopicResultInput {
  topicId: string;
  correctCount: number;
  wrongCount: number;
  blankCount?: number;
}

export interface CreateExamRequest {
  date?: string;
  name: string;
  publisher?: string | null;
  type: ExamTypeDto;
  durationMin?: number | null;
  totalQuestions: number;
  note?: string | null;
  subjectResults: SubjectResultInput[];
  topicResults?: TopicResultInput[];
}

export interface UpdateExamRequest {
  date?: string;
  name: string;
  publisher?: string | null;
  type: ExamTypeDto;
  durationMin?: number | null;
  totalQuestions: number;
  note?: string | null;
  subjectResults: SubjectResultInput[];
  topicResults?: TopicResultInput[];
}

export interface ExamListResponse {
  items: ExamSummaryDto[];
  totalCount: number;
}

// ============================================================================
// BACKUP EXPORT & IMPORT — raw Exams-owned rows (ids preserved)
// ============================================================================

export interface ExamBackupDto {
  id: string;
  userId: string;
  date: string;
  name: string;
  publisher: string | null;
  type: ExamTypeDto;
  durationMin: number | null;
  totalQuestions: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExamSubjectResultBackupDto {
  id: string;
  userId: string;
  examId: string;
  subjectId: string;
  correct: number;
  wrong: number;
  blank: number;
  net: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExamTopicResultBackupDto {
  id: string;
  userId: string;
  examId: string;
  topicId: string;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExamsBackupDto {
  userId: string;
  exportedAt: string;
  exams: ExamBackupDto[];
  examSubjectResults: ExamSubjectResultBackupDto[];
  examTopicResults: ExamTopicResultBackupDto[];
}

/**
 * Backup rows on the way in. `userId` / `net` are optional: ownership is
 * re-bound to the verified JWT sub and `net` is recomputed from correct/wrong.
 */
export type ExamImportRowDto = Omit<ExamBackupDto, "userId" | "createdAt" | "updatedAt"> & {
  userId?: string;
  createdAt?: string;
  updatedAt?: string;
};
export type ExamSubjectResultImportRowDto = Omit<
  ExamSubjectResultBackupDto,
  "userId" | "net" | "createdAt" | "updatedAt"
> & { userId?: string; net?: number; createdAt?: string; updatedAt?: string };
export type ExamTopicResultImportRowDto = Omit<
  ExamTopicResultBackupDto,
  "userId" | "createdAt" | "updatedAt"
> & { userId?: string; createdAt?: string; updatedAt?: string };

export interface ExamsImportRequest {
  exams?: ExamImportRowDto[];
  examSubjectResults?: ExamSubjectResultImportRowDto[];
  examTopicResults?: ExamTopicResultImportRowDto[];
}

export interface ExamsImportResponse {
  success: boolean;
  counts: {
    exams: number;
    examSubjectResults: number;
    examTopicResults: number;
  };
}

// ============================================================================
// INTERNAL (service-authenticated) READ CONTRACTS
// ============================================================================

/**
 * Nightly-cron R2/R3 (`evaluateExamTrendRule`) inputs. One entry per subject
 * with at least 3 `genel_deneme` results: the 3 most-recent nets oldest→newest,
 * plus the newest exam id (dedupe key component).
 */
export interface ExamsTrendInputDto {
  subjectId: string;
  lastThreeNetsChronological: number[];
  latestExamId: string;
}

export interface ExamsTrendInputsResponse {
  subjects: ExamsTrendInputDto[];
}

/** AI Coach context — recent exams slice (all types), newest first. */
export interface ExamsAiRecentExamDto {
  name: string;
  date: string;
  totalNet: number;
  durationMin: number | null;
}

export interface ExamsAiContextDto {
  recentExams: ExamsAiRecentExamDto[];
}

// ============================================================================
// META & HEALTH
// ============================================================================

export interface ExamsMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  capabilities: {
    examsCrud: boolean;
    netCalculation: boolean;
    subjectBreakdown: boolean;
    topicBreakdown: boolean;
  };
}
