/**
 * @fileoverview User Study Progress, Spaced Repetition, and Practice State Contracts.
 * Defines DTOs for topic progress, completion, mastery, wrong answers, and reviews.
 * Invariant: User identity derived exclusively from verified JWT sub.
 */

import type { ComponentHealthCheck, HealthStatus } from "./game.js";

// ============================================================================
// TOPIC PROGRESS & MASTERY DTOS
// ============================================================================

export interface MasteryComponentsDto {
  accuracy: number;
  srLevel: number;
  exam: number | null;
  weights: {
    ws: number;
    wr: number;
    wd: number;
  };
}

export interface TopicProgressDto {
  id?: string;
  userId: string;
  subjectId?: string;
  topicId: string;
  isCompleted: boolean;
  masteryScore: number;
  masteryComponents?: MasteryComponentsDto | null;
  masteryCalculatedAt?: string | null;
  masteryInputVersion?: number;
  updatedAt?: string;
}

export interface SubjectProgressSummaryDto {
  subjectId: string;
  subjectSlug?: string;
  subjectName?: string;
  completedTopicsCount: number;
  totalTopicsCount: number;
  averageMasteryScore: number;
}

export interface UserProgressOverviewDto {
  userId: string;
  subjects: SubjectProgressSummaryDto[];
  totalCompletedTopics: number;
  overallMasteryScore: number;
  totalActiveSrItems: number;
  totalOpenWrongAnswers: number;
}

export interface SetTopicCompletedRequest {
  topicId: string;
}

export interface SetTopicCompletedResponse {
  topicId: string;
  isCompleted: boolean;
  srItemCreated?: boolean;
}

// ============================================================================
// WRONG ANSWERS (YANLIŞ DEFTERİ) DTOS
// ============================================================================

export type MistakeReason =
  | "bilgi_eksikligi"
  | "dikkat_hatasi"
  | "zaman_baskisi"
  | "soru_kokunu_yanlis_okuma"
  | "celdiriciye_dusme"
  | "islem_hatasi"
  | "konu_calisilmamis"
  | "diger";

export type WrongAnswerStatus = "acik" | "cozuldu" | "arsiv";

export type QuestionDifficulty = "kolay" | "orta" | "zor";

export interface WrongAnswerDto {
  id: string;
  userId: string;
  subjectId: string;
  topicId: string;
  photoPath?: string | null;
  source?: string | null;
  difficulty: QuestionDifficulty;
  mistakeReason: string;
  correctReasoning: string;
  tags: string[];
  status: WrongAnswerStatus;
  consecutiveCorrect: number;
  examId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWrongAnswerRequest {
  subjectId: string;
  topicId: string;
  source?: string | null;
  difficulty?: QuestionDifficulty;
  mistakeReason: string;
  correctReasoning: string;
  tags?: string[];
  photoPath?: string | null;
}

export interface UpdateWrongAnswerRequest {
  id: string;
  subjectId: string;
  topicId: string;
  source?: string | null;
  difficulty?: QuestionDifficulty;
  mistakeReason: string;
  correctReasoning: string;
  tags?: string[];
}

export interface WrongAnswerListResponse {
  items: WrongAnswerDto[];
  total: number;
}

/**
 * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — set / clear the `photo_path` of a single
 * wrong answer (the wrong-answer-photo Server Action's only persistence write).
 * `null` clears it. Identity is the verified JWT sub.
 */
export interface SetWrongAnswerPhotoRequest {
  photoPath: string | null;
}

export interface SetWrongAnswerPhotoResponse {
  ok: boolean;
}

// ============================================================================
// SPACED REPETITION (ARALIKLI TEKRAR) DTOS
// ============================================================================

export type SrRefType = "konu" | "yanlis";

export type SrStep = 1 | 3 | 7 | 14 | 30;

export type SrReviewResult = "unuttum" | "kismen" | "hatirladim";

export type SrItemStatus = "aktif" | "kalici" | "donduruldu";

/**
 * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — distinct topic ids of the caller's ACTIVE
 * `konu` SR items (not only the due ones). Consumed by the workbook coverage-gap
 * computation.
 */
export interface ActiveReviewTopicIdsResponse {
  topicIds: string[];
}

export interface SrItemDto {
  id: string;
  userId: string;
  refType: SrRefType;
  topicId?: string | null;
  wrongAnswerId?: string | null;
  currentStep: SrStep;
  nextReviewDate: string;
  status: SrItemStatus;
  lapseCount: number;
  createdAt: string;
}

export interface SubmitSrReviewRequest {
  srItemId: string;
  result: SrReviewResult;
}

export interface SubmitSrReviewResponse {
  srItemId: string;
  stepBefore: number;
  stepAfter: SrStep;
  statusAfter: "aktif" | "kalici";
  nextReviewDate: string;
}

export interface DueReviewsSummaryDto {
  dueTodayCount: number;
  overdueCount: number;
  totalActiveCount: number;
  items: SrItemDto[];
}

// ============================================================================
// STUDY SESSION (ÇALIŞMA KAYDI) DTOS
// ============================================================================

export interface StudySessionDto {
  id: string;
  userId: string;
  date: string;
  subjectId: string;
  topicId: string;
  taskId?: string | null;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
  durationMin?: number | null;
  source?: string | null;
  createdAt: string;
}

export interface CreateStudySessionRequest {
  subjectId: string;
  topicId: string;
  taskId?: string | null;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
  durationMin?: number | null;
  source?: string | null;
  date?: string;
}

export interface UpdateStudySessionRequest {
  id: string;
  subjectId: string;
  topicId: string;
  taskId?: string | null;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
  durationMin?: number | null;
  source?: string | null;
}

export interface StudySessionSummaryDto {
  id: string;
  subjectId: string;
  topicId: string;
  taskId: string | null;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
}

export interface StudySessionMutationImpact {
  affectedTaskIds: string[];
  affectedDates: string[];
}

export interface CreateStudySessionResponse {
  summary: StudySessionSummaryDto;
  impact: StudySessionMutationImpact;
}

export interface UpdateStudySessionResponse {
  success: boolean;
  impact: StudySessionMutationImpact;
}

export interface DeleteStudySessionResponse {
  success: boolean;
  impact: StudySessionMutationImpact;
}

export interface TaskQuestionCountResponse {
  taskId: string;
  totalQuestions: number;
}

export interface BatchTaskQuestionCountRequest {
  taskIds: string[];
}

/**
 * Internal (service-authenticated) variant of the batch task-question-count read.
 * The caller is a trusted service (e.g. the nightly planner-closing flow) with no
 * user JWT, so it supplies an explicit userId. Guarded by `x-service-auth`.
 */
export interface InternalBatchTaskQuestionCountRequest {
  userId: string;
  taskIds: string[];
}

export interface BatchTaskQuestionCountResponse {
  counts: Record<string, number>;
}

/**
 * Per-day study-session activity through a target date. Progress-owned raw input
 * for the (temporary, Core-persisted) daily_metrics streak sub-formula.
 */
export interface StudyDailyActivityDto {
  date: string;
  totalQuestions: number;
}

export interface StudyDailyActivityResponse {
  activity: StudyDailyActivityDto[];
}

export interface StudyDaySubjectTotalDto {
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
}

/** All Progress-owned raw inputs for one day's daily_metrics snapshot. */
export interface StudyDaySessionTotalsDto {
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalBlank: number;
  studyMinutes: number;
  perSubject: Record<string, StudyDaySubjectTotalDto>;
}

// ============================================================================
// HEALTH & META DTOS
// ============================================================================

export interface ProgressMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  capabilities: {
    topicProgress: boolean;
    wrongAnswers: boolean;
    spacedRepetition: boolean;
    studySessions: boolean;
    masteryScore: boolean;
  };
}

export interface ProgressHealthResponse {
  status: HealthStatus;
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  checks?: Record<string, ComponentHealthCheck>;
}

// ============================================================================
// BACKUP / EXPORT & IMPORT DTOS
// ============================================================================

export interface SrReviewBackupDto {
  id?: string;
  userId?: string;
  srItemId: string;
  reviewedAt: string;
  result: string;
  stepBefore: number;
  stepAfter: number;
}

export interface ProgressBackupDto {
  userId: string;
  exportedAt: string;
  userTopicProgress: TopicProgressDto[];
  wrongAnswers: WrongAnswerDto[];
  srItems: SrItemDto[];
  srReviews: SrReviewBackupDto[];
  studySessions: StudySessionDto[];
}

export interface ProgressImportRequest {
  userTopicProgress?: TopicProgressDto[];
  wrongAnswers?: WrongAnswerDto[];
  srItems?: SrItemDto[];
  srReviews?: SrReviewBackupDto[];
  studySessions?: StudySessionDto[];
}

export interface ProgressImportResponse {
  success: boolean;
  counts: {
    userTopicProgress: number;
    wrongAnswers: number;
    srItems: number;
    srReviews: number;
    studySessions: number;
  };
}

// ============================================================================
// AI COACH PROGRESS CONTEXT DTOS
// ============================================================================

export interface ProgressAiTopicCountDto {
  topicId: string;
  wrongCount: number;
}

export interface ProgressAiStudySummaryDto {
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  totalStudyMinutes: number;
}

export interface ProgressAiContextDto {
  todayQuestions: number;
  todayStudyMinutes: number;
  dueReviewsCount: number;
  priorityTopics: ProgressAiTopicCountDto[];
  weakTopics: ProgressAiTopicCountDto[];
  srBacklogCount: number;
  waBacklogCount: number;
  studySummary: ProgressAiStudySummaryDto;
}

// ============================================================================
// CRON INTERNAL DTOS
// ============================================================================

export interface ProgressCronMasteryTopicResultDto {
  topicId: string;
  masteryScore: number;
  /**
   * INSIGHT-RULE-RESTORE-A — R1 (zayıf konu) inputs for this topic, straight from
   * the same last-50 accumulation the mastery calc already performs. The nightly
   * cron feeds these to `evaluateWeakTopicRule` (only for evaluated / dirty
   * topics — the R9 dirty-set exception).
   */
  accumulatedQuestions: number;
  last50AccuracyPct: number;
}

export interface ProgressCronMasteryResponse {
  evaluatedTopicIds: string[];
  results: ProgressCronMasteryTopicResultDto[];
}

export interface ProgressCronSrDebtResponse {
  overdueSrCount: number;
  dueTodaySrCount: number;
}

export interface ProgressPriorityCandidatesResponse {
  priorityUserIds: string[];
}

/**
 * INSIGHT-RULE-RESTORE-A — the Progress-owned inputs the nightly cron's insight
 * step needs to restore R5 (behavioral mistake pattern) and R7 (subject
 * allocation drift) after the Progress residual cutover. Read-only aggregates
 * over `wrong_answers` / `study_sessions`; no new persistence.
 */
export interface ProgressCronBehavioralSubjectDto {
  subjectId: string;
  /** mistake_reason -> count, over wrong answers created in the last 14 days. */
  reasonCounts: Record<string, number>;
}

export interface ProgressCronSubjectQuestionTotalDto {
  subjectId: string;
  /** All-time sum of study-session question_count for the subject. */
  totalQuestions: number;
}

export interface ProgressCronInsightInputsResponse {
  behavioralBySubject: ProgressCronBehavioralSubjectDto[];
  subjectQuestionTotals: ProgressCronSubjectQuestionTotalDto[];
}

