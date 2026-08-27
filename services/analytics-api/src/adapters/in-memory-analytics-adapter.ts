/**
 * @fileoverview In-Memory Analytics Adapter for hermetic unit testing and standalone test isolation.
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
import type { IAnalyticsReader, IProgressDataProvider } from "../domain/types.js";
import {
  calculateAnalyticsSummary,
  calculatePhaseReportMetrics,
  calculateSubjectHealthCards,
  calculateTopicDetail,
  calculateTopicMasteryList,
  calculateTrends,
  calculateWeeklyReportMetrics,
  deriveLearningInsights,
} from "../domain/metrics-calculator.js";

export class InMemoryAnalyticsEngine implements IAnalyticsReader, IProgressDataProvider {
  public overviewMap = new Map<string, UserProgressOverviewDto>();
  public topicProgressMap = new Map<string, TopicProgressDto[]>();
  public wrongAnswersMap = new Map<string, WrongAnswerDto[]>();
  public dueReviewsMap = new Map<string, SrItemDto[]>();
  public studySessionsMap = new Map<string, StudySessionDto[]>();

  // ============================================================================
  // DATA SEEDING / PROVIDER METHODS
  // ============================================================================

  async getProgressOverview(userId: string): Promise<UserProgressOverviewDto | null> {
    return this.overviewMap.get(userId) ?? null;
  }

  async listTopicProgress(userId: string): Promise<TopicProgressDto[]> {
    return this.topicProgressMap.get(userId) ?? [];
  }

  async getTopicProgress(userId: string, topicId: string): Promise<TopicProgressDto | null> {
    const list = this.topicProgressMap.get(userId) ?? [];
    return list.find((t) => t.topicId.toLowerCase() === topicId.toLowerCase()) ?? null;
  }

  async listWrongAnswers(userId: string): Promise<WrongAnswerDto[]> {
    return this.wrongAnswersMap.get(userId) ?? [];
  }

  async listDueReviews(userId: string): Promise<SrItemDto[]> {
    return this.dueReviewsMap.get(userId) ?? [];
  }

  async listStudySessions(userId: string): Promise<StudySessionDto[]> {
    return this.studySessionsMap.get(userId) ?? [];
  }

  // ============================================================================
  // ANALYTICS READ-MODEL METHODS
  // ============================================================================

  async getSummary(userId: string): Promise<AnalyticsSummaryDto> {
    const overview = await this.getProgressOverview(userId);
    const topics = await this.listTopicProgress(userId);
    const wrongs = await this.listWrongAnswers(userId);
    const reviews = await this.listDueReviews(userId);
    const sessions = await this.listStudySessions(userId);

    return calculateAnalyticsSummary(userId, overview, topics, wrongs, reviews, sessions);
  }

  async getSubjectHealthCards(userId: string): Promise<SubjectHealthCardDto[]> {
    const topics = await this.listTopicProgress(userId);
    const wrongs = await this.listWrongAnswers(userId);
    const sessions = await this.listStudySessions(userId);

    return calculateSubjectHealthCards(topics, wrongs, sessions);
  }

  async getTopicMasteryList(userId: string): Promise<TopicMasteryAnalysisDto[]> {
    const topics = await this.listTopicProgress(userId);
    const wrongs = await this.listWrongAnswers(userId);
    const reviews = await this.listDueReviews(userId);
    const sessions = await this.listStudySessions(userId);

    return calculateTopicMasteryList(topics, wrongs, reviews, sessions);
  }

  async getTopicDetail(userId: string, topicId: string): Promise<TopicDetailDto | null> {
    const topic = await this.getTopicProgress(userId, topicId);
    const wrongs = await this.listWrongAnswers(userId);
    const reviews = await this.listDueReviews(userId);

    return calculateTopicDetail(topicId, topic, wrongs, reviews);
  }

  async getWeeklyReportMetrics(
    userId: string,
    options: { isoHafta: string; startDate: string; endDate: string },
  ): Promise<WeeklyReportMetricsDto> {
    const topics = await this.listTopicProgress(userId);
    const sessions = await this.listStudySessions(userId);
    const wrongs = await this.listWrongAnswers(userId);

    return calculateWeeklyReportMetrics(options, topics, sessions, wrongs);
  }

  async getPhaseReportMetrics(
    userId: string,
    options: { faz: string; startDate: string; endDate: string },
  ): Promise<PhaseReportMetricsDto> {
    const sessions = await this.listStudySessions(userId);

    return calculatePhaseReportMetrics(options, sessions);
  }

  async getTrends(userId: string): Promise<TrendMetricsDto> {
    const sessions = await this.listStudySessions(userId);
    const wrongs = await this.listWrongAnswers(userId);

    return calculateTrends(wrongs, sessions);
  }

  async getInsights(userId: string): Promise<LearningInsightsResponse> {
    const summary = await this.getSummary(userId);
    const cards = await this.getSubjectHealthCards(userId);
    const topics = await this.getTopicMasteryList(userId);
    const wrongs = await this.listWrongAnswers(userId);

    return deriveLearningInsights(userId, summary, cards, topics, wrongs);
  }
}

export function createInMemoryAnalyticsEngine(): InMemoryAnalyticsEngine {
  return new InMemoryAnalyticsEngine();
}
