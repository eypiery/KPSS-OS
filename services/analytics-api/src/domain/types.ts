/**
 * @fileoverview Domain Interfaces and Ports for Analytics & Insights Read-Model Engine.
 * Follows Hexagonal Architecture: Analytics is pure read-heavy computation over Progress state.
 */

import type {
  AnalyticsSummaryDto,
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
