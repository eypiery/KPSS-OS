/**
 * @fileoverview Domain Interfaces and Ports for Analytics & Insights Read-Model Engine.
 * Follows Hexagonal Architecture: Analytics is pure read-heavy computation over Progress state.
 */

import type {
  AnalyticsSummaryDto,
  CausalWriteRecorder,
  CreateInsightInput,
  LearnerHomeSourceName,
  InsightDto,
  InsightSnapshotRequest,
  InsightSnapshotResponse,
  InsightStatus,
  InsightsBackupDto,
  InsightsImportRequest,
  InsightsImportResponse,
  LearningInsightsResponse,
  PhaseReportMetricsDto,
  SrItemDto,
  StudySessionDto,
  SubjectHealthCardDto,
  TopicDetailDto,
  TopicMasteryAnalysisDto,
  TopicProgressDto,
  TrendMetricsDto,
  UserProgressOverviewDto,
  WeeklyReportMetricsDto,
  WrongAnswerDto,
} from "@kpss/contracts";
import type { AnalyticsEventContext } from "../events/event-write-context.js";

export interface IProgressDataProvider {
  getProgressOverview(userId: string, authToken?: string): Promise<UserProgressOverviewDto | null>;
  listTopicProgress(userId: string, authToken?: string): Promise<TopicProgressDto[]>;
  getTopicProgress(userId: string, topicId: string, authToken?: string): Promise<TopicProgressDto | null>;
  listWrongAnswers(userId: string, authToken?: string): Promise<WrongAnswerDto[]>;
  listDueReviews(userId: string, authToken?: string): Promise<SrItemDto[]>;
  listStudySessions(userId: string, authToken?: string): Promise<StudySessionDto[]>;
}

export interface IAnalyticsReader {
  getSummary(userId: string, authToken?: string): Promise<AnalyticsSummaryDto>;
  getSubjectHealthCards(userId: string, authToken?: string): Promise<SubjectHealthCardDto[]>;
  getTopicMasteryList(userId: string, authToken?: string): Promise<TopicMasteryAnalysisDto[]>;
  getTopicDetail(userId: string, topicId: string, authToken?: string): Promise<TopicDetailDto | null>;
  getWeeklyReportMetrics(
    userId: string,
    options: { isoHafta: string; startDate: string; endDate: string },
    authToken?: string,
  ): Promise<WeeklyReportMetricsDto>;
  getPhaseReportMetrics(
    userId: string,
    options: { faz: string; startDate: string; endDate: string },
    authToken?: string,
  ): Promise<PhaseReportMetricsDto>;
  getTrends(userId: string, authToken?: string): Promise<TrendMetricsDto>;
  getInsights(userId: string, authToken?: string): Promise<LearningInsightsResponse>;
}

export interface InsightListOptions {
  status?: InsightStatus;
  limit?: number;
  /** Inclusive `created_at::date` lower bound (YYYY-MM-DD) — used by the weekly report feed. */
  from?: string;
  /** Inclusive `created_at::date` upper bound (YYYY-MM-DD). */
  to?: string;
  /** When true, order by severity (kritik > uyari > bilgi) then created_at DESC — the report feed. */
  orderBySeverity?: boolean;
}

/**
 * W4-N — transport-neutral options of an insight WRITE: the ingress lineage its `insight.changed` events are stamped
 * with. When absent the write is its own root operation. The repository never sees headers / a RequestContext.
 */
export interface InsightMutationOptions {
  eventContext?: AnalyticsEventContext | null;
  /**
   * W4-R — receives the stream position of the `insight.changed` events the write's transaction committed (the route
   * reports the last one as `causal`). Only mark-read / archive record into it; nothing when nothing was emitted.
   */
  causal?: CausalWriteRecorder;
}

/**
 * W4-R — the read-api source (`projection_checkpoints.source_name`) of the learner insights stream: the `stream` an
 * insight command reports in its additive `causal` response field.
 */
export const INSIGHTS_CAUSAL_STREAM = "analytics.insights" satisfies LearnerHomeSourceName;

/**
 * W4-N — the Analytics-owned SOURCE SNAPSHOT of one learner's insights (`analytics.getInsightSnapshot` v1;
 * PLATFORM_ARCHITECTURE §R10). Optional capability: only the durable PostgreSQL adapter can provide a consistent
 * snapshot + learner stream sequence, so the in-memory adapter does not.
 *
 * Throws `InsightSnapshotStaleError` / `InsightSnapshotInvalidCursorError` (typed domain outcomes; the transport maps them).
 */
export interface IInsightSnapshotSource {
  getInsightSnapshot(request: InsightSnapshotRequest): Promise<InsightSnapshotResponse>;
}

export interface IInsightsRepository {
  listActiveInsights(userId: string): Promise<InsightDto[]>;
  listInsights(userId: string, options?: InsightListOptions): Promise<InsightDto[]>;
  getInsight(userId: string, id: string): Promise<InsightDto | null>;
  createInsight(userId: string, input: CreateInsightInput, options?: InsightMutationOptions): Promise<InsightDto>;
  upsertInsight(userId: string, input: CreateInsightInput, options?: InsightMutationOptions): Promise<InsightDto>;
  batchUpsertInsights(
    userId: string,
    inputs: CreateInsightInput[],
    options?: InsightMutationOptions,
  ): Promise<{ created: number; skipped: number }>;

  /**
   * Nightly-cron reconcile in one transaction: resolve active insights whose
   * dedupe key is not in `signals` (skipping R1 insights for topics NOT in
   * `evaluatedTopicIds` — the R9 dirty-set exception), then dedupe-insert the
   * triggered signals (`ON CONFLICT (user_id, dedupe_key) DO NOTHING`).
   */
  reconcileInsights(
    userId: string,
    input: { signals: CreateInsightInput[]; evaluatedTopicIds: string[] },
    options?: InsightMutationOptions,
  ): Promise<{ created: number; resolved: number }>;
  markInsightRead(userId: string, id: string, now?: Date, options?: InsightMutationOptions): Promise<boolean>;
  archiveInsight(userId: string, id: string, now?: Date, options?: InsightMutationOptions): Promise<boolean>;
  resolveInsights(userId: string, ids: string[], options?: InsightMutationOptions): Promise<number>;
  exportBackup(userId: string): Promise<InsightsBackupDto>;
  importBackup(
    userId: string,
    data: InsightsImportRequest,
    options?: InsightMutationOptions,
  ): Promise<InsightsImportResponse>;
}

