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
