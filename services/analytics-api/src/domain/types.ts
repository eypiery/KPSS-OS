/**
 * @fileoverview Domain Interfaces and Ports for Analytics & Insights Read-Model Engine.
 * Follows Hexagonal Architecture: Analytics is pure read-heavy computation over Progress state.
 */

import type {
  AnalyticsSummaryDto,
  LearningInsightsResponse,
  SrItemDto,
  StudySessionDto,
  SubjectHealthCardDto,
  TopicMasteryAnalysisDto,
  TopicProgressDto,
  TrendMetricsDto,
  UserProgressOverviewDto,
  WrongAnswerDto,
} from "@kpss/contracts";

export interface IProgressDataProvider {
  getProgressOverview(userId: string, authToken?: string): Promise<UserProgressOverviewDto | null>;
  listTopicProgress(userId: string, authToken?: string): Promise<TopicProgressDto[]>;
  listWrongAnswers(userId: string, authToken?: string): Promise<WrongAnswerDto[]>;
  listDueReviews(userId: string, authToken?: string): Promise<SrItemDto[]>;
  listStudySessions(userId: string, authToken?: string): Promise<StudySessionDto[]>;
}

export interface IAnalyticsReader {
  getSummary(userId: string, authToken?: string): Promise<AnalyticsSummaryDto>;
  getSubjectHealthCards(userId: string, authToken?: string): Promise<SubjectHealthCardDto[]>;
  getTopicMasteryList(userId: string, authToken?: string): Promise<TopicMasteryAnalysisDto[]>;
  getTrends(userId: string, authToken?: string): Promise<TrendMetricsDto>;
  getInsights(userId: string, authToken?: string): Promise<LearningInsightsResponse>;
}
