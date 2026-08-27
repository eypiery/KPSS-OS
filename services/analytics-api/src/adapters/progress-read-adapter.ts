/**
 * @fileoverview Progress Service HTTP Read Adapter for Analytics Engine.
 * Fetches user study progress over verified service seam without direct DB access.
 */

import type {
  AnalyticsSummaryDto,
  DueReviewsSummaryDto,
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
  WrongAnswerListResponse,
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

export class ProgressHttpAnalyticsAdapter implements IAnalyticsReader, IProgressDataProvider {
  private progressApiBaseUrl: string;
  private timeoutMs: number;

  constructor(options: { progressApiBaseUrl: string; timeoutMs?: number }) {
    this.progressApiBaseUrl = options.progressApiBaseUrl.replace(/\/$/, "");
    this.timeoutMs = options.timeoutMs ?? 5000;
  }

  private async fetchProgress<T>(endpoint: string, authToken?: string): Promise<T | null> {
    if (!authToken) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(`${this.progressApiBaseUrl}${endpoint}`, {
        method: "GET",
        headers: {
          Authorization: authToken.startsWith("Bearer ") ? authToken : `Bearer ${authToken}`,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
      });

      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // ============================================================================
  // PROGRESS DATA PROVIDER
  // ============================================================================

  async getProgressOverview(userId: string, authToken?: string): Promise<UserProgressOverviewDto | null> {
    return this.fetchProgress<UserProgressOverviewDto>("/v1/progress/overview", authToken);
  }

  async listTopicProgress(userId: string, authToken?: string): Promise<TopicProgressDto[]> {
    const res = await this.fetchProgress<TopicProgressDto[]>("/v1/progress/topics", authToken);
    return res ?? [];
  }

  async getTopicProgress(userId: string, topicId: string, authToken?: string): Promise<TopicProgressDto | null> {
    return this.fetchProgress<TopicProgressDto>(`/v1/progress/topics/${encodeURIComponent(topicId)}`, authToken);
  }

  async listWrongAnswers(userId: string, authToken?: string): Promise<WrongAnswerDto[]> {
    const res = await this.fetchProgress<WrongAnswerListResponse>("/v1/wrong-answers", authToken);
    return res?.items ?? [];
  }

  async listDueReviews(userId: string, authToken?: string): Promise<SrItemDto[]> {
    const res = await this.fetchProgress<DueReviewsSummaryDto>("/v1/reviews/due", authToken);
    return res?.items ?? [];
  }

  async listStudySessions(userId: string, authToken?: string): Promise<StudySessionDto[]> {
    const res = await this.fetchProgress<StudySessionDto[]>("/v1/study-sessions", authToken);
    return res ?? [];
  }

  // ============================================================================
  // ANALYTICS READ-MODEL METHODS
  // ============================================================================

  async getSummary(userId: string, authToken?: string): Promise<AnalyticsSummaryDto> {
    const [overview, topics, wrongs, reviews, sessions] = await Promise.all([
      this.getProgressOverview(userId, authToken),
      this.listTopicProgress(userId, authToken),
      this.listWrongAnswers(userId, authToken),
      this.listDueReviews(userId, authToken),
      this.listStudySessions(userId, authToken),
    ]);

    return calculateAnalyticsSummary(userId, overview, topics, wrongs, reviews, sessions);
  }

  async getSubjectHealthCards(userId: string, authToken?: string): Promise<SubjectHealthCardDto[]> {
    const [topics, wrongs, sessions] = await Promise.all([
      this.listTopicProgress(userId, authToken),
      this.listWrongAnswers(userId, authToken),
      this.listStudySessions(userId, authToken),
    ]);

    return calculateSubjectHealthCards(topics, wrongs, sessions);
  }

  async getTopicMasteryList(userId: string, authToken?: string): Promise<TopicMasteryAnalysisDto[]> {
    const [topics, wrongs, reviews, sessions] = await Promise.all([
      this.listTopicProgress(userId, authToken),
      this.listWrongAnswers(userId, authToken),
      this.listDueReviews(userId, authToken),
      this.listStudySessions(userId, authToken),
    ]);

    return calculateTopicMasteryList(topics, wrongs, reviews, sessions);
  }

  async getTopicDetail(userId: string, topicId: string, authToken?: string): Promise<TopicDetailDto | null> {
    const [topic, wrongs, reviews] = await Promise.all([
      this.getTopicProgress(userId, topicId, authToken),
      this.listWrongAnswers(userId, authToken),
      this.listDueReviews(userId, authToken),
    ]);

    return calculateTopicDetail(topicId, topic, wrongs, reviews);
  }

  async getWeeklyReportMetrics(
    userId: string,
    options: { isoHafta: string; startDate: string; endDate: string },
    authToken?: string,
  ): Promise<WeeklyReportMetricsDto> {
    const [topics, sessions, wrongs] = await Promise.all([
      this.listTopicProgress(userId, authToken),
      this.listStudySessions(userId, authToken),
      this.listWrongAnswers(userId, authToken),
    ]);

    return calculateWeeklyReportMetrics(options, topics, sessions, wrongs);
  }

  async getPhaseReportMetrics(
    userId: string,
    options: { faz: string; startDate: string; endDate: string },
    authToken?: string,
  ): Promise<PhaseReportMetricsDto> {
    const sessions = await this.listStudySessions(userId, authToken);

    return calculatePhaseReportMetrics(options, sessions);
  }

  async getTrends(userId: string, authToken?: string): Promise<TrendMetricsDto> {
    const [sessions, wrongs] = await Promise.all([
      this.listStudySessions(userId, authToken),
      this.listWrongAnswers(userId, authToken),
    ]);

    return calculateTrends(wrongs, sessions);
  }

  async getInsights(userId: string, authToken?: string): Promise<LearningInsightsResponse> {
    const [summary, cards, topics, wrongs] = await Promise.all([
      this.getSummary(userId, authToken),
      this.getSubjectHealthCards(userId, authToken),
      this.getTopicMasteryList(userId, authToken),
      this.listWrongAnswers(userId, authToken),
    ]);

    return deriveLearningInsights(userId, summary, cards, topics, wrongs);
  }
}

export function createProgressHttpAnalyticsAdapter(options: {
  progressApiBaseUrl: string;
  timeoutMs?: number;
}): ProgressHttpAnalyticsAdapter {
  return new ProgressHttpAnalyticsAdapter(options);
}
