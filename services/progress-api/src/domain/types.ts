/**
 * @fileoverview Domain Ports and Repository Interfaces for Progress Service.
 * Isolates persistence and external dependencies from domain logic.
 */

import type { LearnerStateEvidenceSource } from "@kpss/service-core";
import type {
  CreateStudySessionRequest,
  CreateStudySessionResponse,
  GetStudySessionSnapshotRequest,
  GetStudySessionSnapshotResponse,
  ReviewItemSnapshotRequest,
  ReviewItemSnapshotResponse,
  CreateWrongAnswerRequest,
  MasteryComponentsDto,
  ProgressAiContextDto,
  ProgressBackupDto,
  ProgressCronInsightInputsResponse,
  ProgressCronMasteryResponse,
  ProgressCronSrDebtResponse,
  ProgressImportRequest,
  ProgressImportResponse,
  SrItemDto,
  SrRefType,
  SrReviewResult,
  StudySessionDto,
  StudySessionMutationImpact,
  SubmitSrReviewResponse,
  TopicProgressDto,
  UpdateStudySessionRequest,
  UpdateWrongAnswerRequest,
  UserProgressOverviewDto,
  WrongAnswerDto,
  CausalWriteRecorder,
  LearnerHomeSourceName,
} from "@kpss/contracts";

/**
 * W4-R — the read-api sources (`projection_checkpoints.source_name`) of the two Progress learner streams: the `stream` a
 * Progress command reports in its additive `causal` response field.
 */
export const STUDY_SESSIONS_CAUSAL_STREAM = "progress.study_sessions" satisfies LearnerHomeSourceName;
export const REVIEW_ITEMS_CAUSAL_STREAM = "progress.review_items" satisfies LearnerHomeSourceName;

export interface IProgressRepository {
  getTopicProgress(userId: string, topicId: string): Promise<TopicProgressDto | null>;
  listUserTopicProgress(userId: string): Promise<TopicProgressDto[]>;
  setTopicCompleted(
    userId: string,
    topicId: string,
    options?: ReviewItemMutationOptions,
  ): Promise<{ isCompleted: boolean; srItemCreated?: boolean }>;
  updateMastery(userId: string, topicId: string, score: number, components?: MasteryComponentsDto): Promise<void>;
  getUserOverview(userId: string): Promise<UserProgressOverviewDto>;
  runCronMastery(userId: string): Promise<ProgressCronMasteryResponse>;
}

export interface IWrongAnswerRepository {
  listWrongAnswers(
    userId: string,
    options?: { status?: string; subjectId?: string; limit?: number; ids?: string[] },
  ): Promise<WrongAnswerDto[]>;
  getWrongAnswer(userId: string, id: string): Promise<WrongAnswerDto | null>;
  createWrongAnswer(
    userId: string,
    input: CreateWrongAnswerRequest,
    options?: ReviewItemMutationOptions,
  ): Promise<{ id: string }>;
  updateWrongAnswer(userId: string, input: UpdateWrongAnswerRequest): Promise<void>;
  /** PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — set/clear `photo_path` only. false = not the caller's row. */
  setPhotoPath(userId: string, id: string, photoPath: string | null): Promise<boolean>;
  deleteWrongAnswer(userId: string, id: string, options?: ReviewItemMutationOptions): Promise<void>;
}

export interface ISpacedRepetitionRepository {
  listDueReviews(userId: string, today?: string): Promise<SrItemDto[]>;
  /** PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — distinct topic ids of ACTIVE `konu` SR items. */
  listActiveTopicIds(userId: string): Promise<string[]>;
  getSrItem(userId: string, id: string): Promise<SrItemDto | null>;
  createSrItem(
    userId: string,
    input: { refType: SrRefType; topicId?: string; wrongAnswerId?: string; nextReviewDate: string },
    options?: ReviewItemMutationOptions,
  ): Promise<SrItemDto>;
  recordReview(
    userId: string,
    srItemId: string,
    result: SrReviewResult,
    today: string,
    options?: ReviewItemMutationOptions,
  ): Promise<SubmitSrReviewResponse>;
  getSrDebt(userId: string, today: string): Promise<ProgressCronSrDebtResponse>;
}

/**
 * Options for {@link IStudySessionRepository.createStudySession}. `eventContext`
 * carries the transport-neutral request lineage the §M9.3 outbox event is
 * stamped with; when absent, the creation is treated as its own root.
 */
export interface CreateStudySessionOptions {
  now?: Date;
  eventContext?: import("../events/event-write-context.js").StudySessionEventContext | null;
  /** W4-R — receives the stream position of the `study.session.changed` event the creation committed. */
  causal?: CausalWriteRecorder;
}

/**
 * Transport-neutral options for a study-session MUTATION (update / delete /
 * import): the request lineage the `study.session.changed` events are stamped
 * with. When absent the mutation is its own root operation. The repository never
 * sees headers / a RequestContext.
 */
export interface StudySessionMutationOptions {
  eventContext?: import("../events/event-write-context.js").StudySessionEventContext | null;
  /**
   * W4-R — receives the stream position of the source events the write's transaction committed (the route reports the
   * last one as `causal`). Only the commands of W4-R record into it; nothing is recorded when nothing was emitted.
   */
  causal?: CausalWriteRecorder;
}

/**
 * W4-N — transport-neutral options for a review-item (`sr_items`) write: the request lineage its
 * `review.item.changed` events are stamped with (the same bag as a study-session mutation). When absent the write is
 * its own root operation.
 */
export type ReviewItemMutationOptions = StudySessionMutationOptions;

export interface IStudySessionRepository {
  listStudySessions(userId: string, options?: { limit?: number; date?: string; taskId?: string }): Promise<StudySessionDto[]>;
  getTaskQuestionCount(userId: string, taskId: string): Promise<number>;
  getBatchTaskQuestionCounts(userId: string, taskIds: string[]): Promise<Map<string, number>>;
  /** Per-day study-session question totals through a target date (streak sub-formula input). */
  getDailyActivity(userId: string, throughDate: string): Promise<{ date: string; totalQuestions: number }[]>;
  /** All Progress-owned raw inputs for one day's daily_metrics snapshot. */
  getDaySessionTotals(userId: string, date: string): Promise<import("@kpss/contracts").StudyDaySessionTotalsDto>;
  createStudySession(
    userId: string,
    input: CreateStudySessionRequest,
    options?: CreateStudySessionOptions,
  ): Promise<CreateStudySessionResponse>;
  updateStudySession(
    userId: string,
    input: UpdateStudySessionRequest,
    options?: StudySessionMutationOptions,
  ): Promise<StudySessionMutationImpact>;
  deleteStudySession(
    userId: string,
    id: string,
    options?: StudySessionMutationOptions,
  ): Promise<StudySessionMutationImpact>;
}

/**
 * W4-A — the Progress-owned SOURCE SNAPSHOT of one learner's study sessions
 * (`progress.getStudySessionSnapshot` v1; PLATFORM_ARCHITECTURE §R10). Optional
 * capability: only the durable PostgreSQL adapter can provide a consistent
 * snapshot + learner stream sequence, so the in-memory adapter does not.
 *
 * Throws `StudySessionSnapshotStaleError` / `StudySessionSnapshotInvalidCursorError`
 * (typed domain outcomes; the transport maps them).
 */
export interface IStudySessionSourceRepository {
  getStudySessionSnapshot(request: GetStudySessionSnapshotRequest): Promise<GetStudySessionSnapshotResponse>;
}

/**
 * W4-N — the Progress-owned SOURCE SNAPSHOT of one learner's live review items (`progress.getReviewItemSnapshot` v1).
 * Optional capability: only the durable PostgreSQL adapter provides it.
 *
 * Throws `ReviewItemSnapshotStaleError` / `ReviewItemSnapshotInvalidCursorError` (typed domain outcomes; the transport
 * maps them).
 */
export interface IReviewItemSourceRepository {
  getReviewItemSnapshot(request: ReviewItemSnapshotRequest): Promise<ReviewItemSnapshotResponse>;
}

export interface IProgressBackupRepository {
  exportBackup(userId: string): Promise<ProgressBackupDto>;
  importBackup(
    userId: string,
    data: ProgressImportRequest,
    options?: StudySessionMutationOptions,
  ): Promise<ProgressImportResponse>;
  getAiContext(userId: string, today: string): Promise<ProgressAiContextDto>;
  getPriorityCandidates(today: string): Promise<string[]>;
  /**
   * INSIGHT-RULE-RESTORE-A — read-only aggregates the nightly cron needs to
   * restore R5 (behavioral) + R7 (allocation drift). `today` is the caller's
   * TRT date; the behavioral window is `[today - 14 days, now]`.
   */
  getCronInsightInputs(userId: string, today: string): Promise<ProgressCronInsightInputsResponse>;
}

export interface ProgressRepositories {
  progress: IProgressRepository;
  wrongAnswers: IWrongAnswerRepository;
  sr: ISpacedRepetitionRepository;
  studySessions: IStudySessionRepository;
  /** W4-A — the durable source snapshot capability (PostgreSQL adapter only). */
  studySessionSource?: IStudySessionSourceRepository;
  /** W4-N — the durable review-item source snapshot capability (PostgreSQL adapter only). */
  reviewItemSource?: IReviewItemSourceRepository;
  /** W3-N1 — learner-state evidence for the Preparation baseline migration (PostgreSQL adapter only). */
  learnerStateEvidence?: LearnerStateEvidenceSource;
  /** W7-B — the Learning baseline capability `progress.get-learning-baseline` v1 (PostgreSQL only; read-only adapter). */
  learningBaseline?: import("./learning-legacy-values.js").LearningBaselineSource;
  backup: IProgressBackupRepository;
  system: IProgressBackupRepository;
}


