/**
 * @fileoverview Domain Interfaces and Ports for Analytics & Insights Read-Model Engine.
 * Follows Hexagonal Architecture: Analytics is pure read-heavy computation over Progress state.
 */

import type {
  AnalyticsSummaryDto,
  CreateInsightInput,
  InsightDto,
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

export interface IInsightsRepository {
  listActiveInsights(userId: string): Promise<InsightDto[]>;
  listInsights(userId: string, options?: InsightListOptions): Promise<InsightDto[]>;
  getInsight(userId: string, id: string): Promise<InsightDto | null>;
  createInsight(userId: string, input: CreateInsightInput): Promise<InsightDto>;
  upsertInsight(userId: string, input: CreateInsightInput): Promise<InsightDto>;
  batchUpsertInsights(userId: string, inputs: CreateInsightInput[]): Promise<{ created: number; skipped: number }>;

  /**
   * Nightly-cron reconcile in one transaction: resolve active insights whose
   * dedupe key is not in `signals` (skipping R1 insights for topics NOT in
   * `evaluatedTopicIds` — the R9 dirty-set exception), then dedupe-insert the
   * triggered signals (`ON CONFLICT (user_id, dedupe_key) DO NOTHING`).
   */
  reconcileInsights(
    userId: string,
    input: { signals: CreateInsightInput[]; evaluatedTopicIds: string[] },
  ): Promise<{ created: number; resolved: number }>;
  markInsightRead(userId: string, id: string, now?: Date): Promise<boolean>;
  archiveInsight(userId: string, id: string, now?: Date): Promise<boolean>;
  resolveInsights(userId: string, ids: string[]): Promise<number>;
  exportBackup(userId: string): Promise<InsightsBackupDto>;
  importBackup(userId: string, data: InsightsImportRequest): Promise<InsightsImportResponse>;
}

