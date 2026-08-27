/**
 * @fileoverview In-Memory Analytics Adapter for hermetic unit testing and standalone test isolation.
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
import type { IAnalyticsReader, IProgressDataProvider } from "../domain/types.js";
import {
  calculateAnalyticsSummary,
  calculateSubjectHealthCards,
  calculateTopicMasteryList,
  calculateTrends,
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

  async getTrends(userId: string): Promise<TrendMetricsDto> {
    const wrongs = await this.listWrongAnswers(userId);
    const sessions = await this.listStudySessions(userId);

    return calculateTrends(wrongs, sessions);
  }

  async getInsights(userId: string): Promise<LearningInsightsResponse> {
    const summary = await this.getSummary(userId);
    const subjectCards = await this.getSubjectHealthCards(userId);
    const topicList = await this.getTopicMasteryList(userId);
    const wrongs = await this.listWrongAnswers(userId);

    return deriveLearningInsights(userId, summary, subjectCards, topicList, wrongs);
  }
}

export function createInMemoryAnalyticsEngine(): InMemoryAnalyticsEngine {
  return new InMemoryAnalyticsEngine();
}
