/**
 * @fileoverview Typed Edge Gateway Client for Standalone Analytics Service.
 * Connects Next.js Server Components / Actions to Analytics API on port 3006 (or configured URL).
 */

import type {
  AnalyticsMetaDto,
  AnalyticsSummaryDto,
  LearningInsightsResponse,
  SubjectHealthCardDto,
  TopicMasteryAnalysisDto,
  TrendMetricsDto,
} from "@kpss/contracts";

export class AnalyticsServiceClient {
  private baseUrl: string;
  private timeoutMs: number;

  constructor(options?: { baseUrl?: string; timeoutMs?: number }) {
    this.baseUrl = (
      options?.baseUrl ||
      process.env.ANALYTICS_API_BASE_URL ||
      "http://127.0.0.1:3006"
    ).replace(/\/$/, "");
    this.timeoutMs = options?.timeoutMs ?? 4000;
  }

  private async fetchWithTimeout<T>(
    endpoint: string,
    options: RequestInit = {},
    authToken?: string,
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
    };

    if (authToken) {
      headers.Authorization = authToken.startsWith("Bearer ")
        ? authToken
        : `Bearer ${authToken}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw new Error(
          `Analytics API error (${response.status}): ${errorText || response.statusText}`,
        );
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  public async getMeta(): Promise<AnalyticsMetaDto | null> {
    try {
      return await this.fetchWithTimeout<AnalyticsMetaDto>("/v1/meta");
    } catch {
      return null;
    }
  }

  public async getSummary(authToken: string): Promise<AnalyticsSummaryDto | null> {
    try {
      return await this.fetchWithTimeout<AnalyticsSummaryDto>(
        "/v1/summary",
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async getSubjectHealthCards(authToken: string): Promise<SubjectHealthCardDto[]> {
    try {
      return await this.fetchWithTimeout<SubjectHealthCardDto[]>(
        "/v1/subjects",
        {},
        authToken,
      );
    } catch {
      return [];
    }
  }

  public async getTopicMasteryList(
    authToken: string,
    subjectId?: string,
  ): Promise<TopicMasteryAnalysisDto[]> {
    try {
      const endpoint = subjectId
        ? `/v1/topics?subjectId=${encodeURIComponent(subjectId)}`
        : "/v1/topics";
      return await this.fetchWithTimeout<TopicMasteryAnalysisDto[]>(
        endpoint,
        {},
        authToken,
      );
    } catch {
      return [];
    }
  }

  public async getTrends(authToken: string): Promise<TrendMetricsDto | null> {
    try {
      return await this.fetchWithTimeout<TrendMetricsDto>(
        "/v1/trends",
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async getInsights(authToken: string): Promise<LearningInsightsResponse | null> {
    try {
      return await this.fetchWithTimeout<LearningInsightsResponse>(
        "/v1/insights",
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }
}

export const analyticsServiceClient = new AnalyticsServiceClient();
