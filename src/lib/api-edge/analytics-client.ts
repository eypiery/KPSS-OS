/**
 * @fileoverview Typed Edge Gateway Client for the Standalone Analytics service.
 * Server-side only — the browser never learns the physical Analytics URL or the
 * internal Core -> Analytics pair credential. Read failures return null / [] (the consumer shows an
 * empty/error state); there is NEVER a Core `insights` fallback.
 */

import "server-only";
import type {
  AnalyticsMetaDto,
  AnalyticsSummaryDto,
  CreateInsightInput,
  InsightDto,
  InsightsBackupDto,
  InsightsImportResponse,
  InsightsListResponse,
  InsightsReconcileInternalResponse,
  LearningInsightsResponse,
  PhaseReportMetricsDto,
  SubjectHealthCardDto,
  TopicDetailDto,
  TopicMasteryAnalysisDto,
  TrendMetricsDto,
  WeeklyReportMetricsDto,
} from "@kpss/contracts";
import { HEADER_REQUEST_ID, causalWriteOf, type CausalWriteToken, type WithCausalWrite } from "@kpss/contracts";
import { correlationHeadersFor } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";

export class AnalyticsServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalyticsServiceUnavailableError";
  }
}

export interface AnalyticsServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  serviceSecret?: string;
}

interface CallOptions {
  method?: "GET" | "POST" | "PUT";
  body?: unknown;
  authToken?: string;
  /** Use the Core -> Analytics pair credential + explicit userId (cron only). */
  system?: boolean;
}

export class AnalyticsServiceClient {
  private readonly explicitBaseUrl?: string;
  private readonly explicitSecret?: string;
  private readonly timeoutMs: number;

  constructor(options?: AnalyticsServiceClientOptions) {
    this.explicitBaseUrl = options?.baseUrl;
    this.explicitSecret = options?.serviceSecret;
    this.timeoutMs = options?.timeoutMs ?? 4000;
  }

  private get baseUrl(): string {
    return (
      this.explicitBaseUrl ??
      process.env.ANALYTICS_API_BASE_URL ??
      "http://127.0.0.1:3006"
    ).replace(/\/$/, "");
  }

  private get serviceSecret(): string | undefined {
    return this.explicitSecret ?? process.env.ANALYTICS_SERVICE_SECRET;
  }

  private async call<T>(path: string, opts: CallOptions = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `next-analytics-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    // W0-C2 — correlation/causation/W3C trace headers for this BFF hop.
    Object.assign(headers, correlationHeadersFor({ lineage: await currentRequestLineage() }));
    if (opts.system) {
      if (!this.serviceSecret) {
        throw new Error("AnalyticsServiceClient: system call requires ANALYTICS_SERVICE_SECRET.");
      }
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
    } else if (opts.authToken) {
      headers.Authorization = `Bearer ${opts.authToken}`;
    }

    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: opts.method ?? "GET",
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        if (res.status >= 500) {
          throw new AnalyticsServiceUnavailableError(`Analytics API ${res.status} for ${path}: ${text}`);
        }
        throw new Error(`Analytics API ${res.status} for ${path}: ${text}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof AnalyticsServiceUnavailableError) throw err;
      if (err instanceof Error && (err.name === "AbortError" || err.name === "TypeError")) {
        throw new AnalyticsServiceUnavailableError(`Analytics API unreachable for ${path}: ${err.message}`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- computed read-model (unchanged; failure → null/[]) ----

  public async getMeta(): Promise<AnalyticsMetaDto | null> {
    try {
      return await this.call<AnalyticsMetaDto>("/v1/meta");
    } catch {
      return null;
    }
  }

  public async getSummary(authToken: string): Promise<AnalyticsSummaryDto | null> {
    try {
      return await this.call<AnalyticsSummaryDto>("/v1/summary", { authToken });
    } catch {
      return null;
    }
  }

  public async getSubjectHealthCards(authToken: string): Promise<SubjectHealthCardDto[]> {
    try {
      return await this.call<SubjectHealthCardDto[]>("/v1/subjects", { authToken });
    } catch {
      return [];
    }
  }

  public async getTopicMasteryList(authToken: string, subjectId?: string): Promise<TopicMasteryAnalysisDto[]> {
    try {
      const qs = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : "";
      return await this.call<TopicMasteryAnalysisDto[]>(`/v1/topics${qs}`, { authToken });
    } catch {
      return [];
    }
  }

  public async getTopicDetail(authToken: string, topicId: string): Promise<TopicDetailDto | null> {
    try {
      return await this.call<TopicDetailDto>(`/v1/topics/${encodeURIComponent(topicId)}/detail`, { authToken });
    } catch {
      return null;
    }
  }

  public async getTrends(authToken: string): Promise<TrendMetricsDto | null> {
    try {
      return await this.call<TrendMetricsDto>("/v1/trends", { authToken });
    } catch {
      return null;
    }
  }

  public async getWeeklyReportMetrics(
    authToken: string,
    options: { isoHafta: string; startDate: string; endDate: string },
  ): Promise<WeeklyReportMetricsDto | null> {
    try {
      const qs = `?isoHafta=${encodeURIComponent(options.isoHafta)}&startDate=${encodeURIComponent(options.startDate)}&endDate=${encodeURIComponent(options.endDate)}`;
      return await this.call<WeeklyReportMetricsDto>(`/v1/reports/weekly${qs}`, { authToken });
    } catch {
      return null;
    }
  }

  public async getPhaseReportMetrics(
    authToken: string,
    options: { faz: string; startDate: string; endDate: string },
  ): Promise<PhaseReportMetricsDto | null> {
    try {
      const qs = `?faz=${encodeURIComponent(options.faz)}&startDate=${encodeURIComponent(options.startDate)}&endDate=${encodeURIComponent(options.endDate)}`;
      return await this.call<PhaseReportMetricsDto>(`/v1/reports/phase${qs}`, { authToken });
    } catch {
      return null;
    }
  }

  public async getLearningInsights(authToken: string): Promise<LearningInsightsResponse | null> {
    try {
      return await this.call<LearningInsightsResponse>("/v1/insights/learning", { authToken });
    } catch {
      return null;
    }
  }

  // ---- persisted insights (INSIGHTS-CUTOVER-A) ----

  /** Highest-severity-first active insight strip. Failure → [] (no Core fallback). */
  public async listActiveInsights(authToken: string): Promise<InsightDto[]> {
    try {
      const res = await this.call<InsightsListResponse>("/v1/insights/active", { authToken });
      return res.insights;
    } catch {
      return [];
    }
  }

  public async listInsights(
    authToken: string,
    opts?: { status?: string; from?: string; to?: string; limit?: number; orderBySeverity?: boolean },
  ): Promise<InsightDto[]> {
    try {
      const qs = new URLSearchParams();
      if (opts?.status) qs.set("status", opts.status);
      if (opts?.from) qs.set("from", opts.from);
      if (opts?.to) qs.set("to", opts.to);
      if (opts?.limit) qs.set("limit", String(opts.limit));
      if (opts?.orderBySeverity) qs.set("orderBySeverity", "1");
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      const res = await this.call<InsightsListResponse>(`/v1/insights${suffix}`, { authToken });
      return res.insights;
    } catch {
      return [];
    }
  }

  /** Mutations surface failure so the action can report it (no silent success). */
  /** W4-R: `onCausalWrite` receives the validated `causal` position of a successful write (never called otherwise). */
  public async markInsightRead(authToken: string, id: string, onCausalWrite?: (token: CausalWriteToken) => void): Promise<boolean> {
    const res = await this.call<WithCausalWrite<{ ok: boolean }>>(`/v1/insights/${encodeURIComponent(id)}/read`, {
      method: "POST",
      authToken,
      body: {},
    });
    const token = res.ok ? causalWriteOf(res) : undefined;
    if (token !== undefined) onCausalWrite?.(token);
    return res.ok;
  }

  /** W4-R: `onCausalWrite` receives the validated `causal` position of a successful write (never called otherwise). */
  public async archiveInsight(authToken: string, id: string, onCausalWrite?: (token: CausalWriteToken) => void): Promise<boolean> {
    const res = await this.call<WithCausalWrite<{ ok: boolean }>>(`/v1/insights/${encodeURIComponent(id)}/archive`, {
      method: "POST",
      authToken,
      body: {},
    });
    const token = res.ok ? causalWriteOf(res) : undefined;
    if (token !== undefined) onCausalWrite?.(token);
    return res.ok;
  }

  public async exportInsightsBackup(authToken: string): Promise<InsightsBackupDto> {
    return this.call<InsightsBackupDto>("/v1/insights/export", { authToken });
  }

  public async importInsightsBackup(
    authToken: string,
    insights: InsightDto[],
  ): Promise<InsightsImportResponse> {
    return this.call<InsightsImportResponse>("/v1/insights/import", {
      method: "PUT",
      authToken,
      body: { insights },
    });
  }

  // ---- internal (cron / x-service-auth) ----

  public async systemListActiveInsights(userId: string): Promise<InsightDto[]> {
    const res = await this.call<InsightsListResponse>(
      `/v1/internal/insights/active?userId=${encodeURIComponent(userId)}`,
      { system: true },
    );
    return res.insights;
  }

  public async systemReconcileInsights(
    userId: string,
    input: { signals: CreateInsightInput[]; evaluatedTopicIds: string[] },
  ): Promise<InsightsReconcileInternalResponse> {
    return this.call<InsightsReconcileInternalResponse>("/v1/internal/insights/reconcile", {
      method: "POST",
      system: true,
      body: { userId, signals: input.signals, evaluatedTopicIds: input.evaluatedTopicIds },
    });
  }
}

export const analyticsServiceClient = new AnalyticsServiceClient();
