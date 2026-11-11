/**
 * @fileoverview Typed edge/gateway client for Standalone Progress API.
 * Follows distributed service contract patterns with timeout, trace correlation,
 * and Authorization forwarding.
 *
 * Browser must never know the physical Progress API URL.
 * This client runs server-side only (Edge/Node).
 */

import "server-only";

import {
  HEADER_REQUEST_ID,
  causalWriteOf,
  type CausalWriteToken,
  type TopicProgressDto,
  type UserProgressOverviewDto,
  type SetTopicCompletedResponse,
  type WrongAnswerDto,
  type WrongAnswerListResponse,
  type CreateWrongAnswerRequest,
  type UpdateWrongAnswerRequest,
  type DueReviewsSummaryDto,
  type SubmitSrReviewRequest,
  type SubmitSrReviewResponse,
  type StudySessionDto,
  type CreateStudySessionRequest,
  type CreateStudySessionResponse,
  type UpdateStudySessionResponse,
  type DeleteStudySessionResponse,
  type ProgressBackupDto,
  type ProgressImportRequest,
  type ProgressImportResponse,
  type ActiveReviewTopicIdsResponse,
  type ProgressAiContextDto,
  type ProgressCronInsightInputsResponse,
  type ProgressCronMasteryResponse,
  type ProgressCronSrDebtResponse,
  type ProgressPriorityCandidatesResponse,
  type ProgressMetaDto,
  type WithCausalWrite,
} from "@kpss/contracts";
import { correlationHeadersFor } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";


export interface ProgressServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  serviceSecret?: string;
}

export class ProgressServiceClient {
  private readonly explicitBaseUrl?: string;
  private readonly explicitServiceSecret?: string;
  private readonly timeoutMs: number;

  constructor(options?: ProgressServiceClientOptions) {
    this.explicitBaseUrl = options?.baseUrl;
    this.explicitServiceSecret = options?.serviceSecret;
    this.timeoutMs = options?.timeoutMs ?? 3000;
  }

  /**
   * Resolved per call: a constructor override wins, otherwise the current env.
   * Reading env lazily keeps the module-level singleton usable in tests that
   * only learn the service URL after an in-process server binds a port.
   */
  private get baseUrl(): string {
    return (
      this.explicitBaseUrl ??
      process.env.PROGRESS_API_BASE_URL ??
      "http://127.0.0.1:3005"
    ).replace(/\/$/, "");
  }

  private get serviceSecret(): string | undefined {
    return this.explicitServiceSecret ?? process.env.PROGRESS_SERVICE_SECRET;
  }

  private serviceHeaders(): Record<string, string> {
    if (!this.serviceSecret) {
      throw new Error("ProgressServiceClient: system call requires PROGRESS_SERVICE_SECRET.");
    }
    return createCoreServiceAuthHeaders(this.serviceSecret);
  }

  /** Per-day question totals through a date — system (x-service-auth). */
  public async systemGetDailyActivity(
    userId: string,
    through: string,
  ): Promise<Array<{ date: string; totalQuestions: number }>> {
    const res = await this.fetchWithTimeout<{ activity: Array<{ date: string; totalQuestions: number }> }>(
      `/v1/internal/progress/study-daily-activity?userId=${userId}&through=${through}`,
      { headers: this.serviceHeaders() },
    );
    return res.activity;
  }

  /** All Progress-owned raw inputs for one day's daily_metrics — system. */
  public async systemGetDaySessionTotals(userId: string, date: string) {
    return this.fetchWithTimeout<import("@kpss/contracts").StudyDaySessionTotalsDto>(
      `/v1/internal/progress/day-session-totals?userId=${userId}&date=${date}`,
      { headers: this.serviceHeaders() },
    );
  }

  /** Batch task question totals — system. */
  public async systemGetBatchTaskQuestionCounts(
    userId: string,
    taskIds: string[],
  ): Promise<Record<string, number>> {
    if (taskIds.length === 0) return {};
    const res = await this.fetchWithTimeout<{ counts: Record<string, number> }>(
      "/v1/internal/progress/tasks/batch-total-questions",
      { method: "POST", headers: this.serviceHeaders(), body: JSON.stringify({ userId, taskIds }) },
    );
    return res.counts ?? {};
  }

  /** AI Coach context progress slice — system (x-service-auth). */
  public async systemGetAiContext(
    userId: string,
    today?: string,
  ): Promise<ProgressAiContextDto | null> {
    try {
      const qs = today ? `?userId=${userId}&today=${encodeURIComponent(today)}` : `?userId=${userId}`;
      return await this.fetchWithTimeout<ProgressAiContextDto>(
        `/v1/internal/progress/ai-context${qs}`,
        { headers: this.serviceHeaders() },
      );
    } catch {
      return null;
    }
  }

  /** Nightly cron mastery recalculation — system (x-service-auth). */
  public async systemRunCronMastery(
    userId: string,
  ): Promise<ProgressCronMasteryResponse | null> {
    try {
      return await this.fetchWithTimeout<ProgressCronMasteryResponse>(
        "/v1/internal/progress/cron/mastery",
        {
          method: "POST",
          headers: this.serviceHeaders(),
          body: JSON.stringify({ userId }),
        },
      );
    } catch {
      return null;
    }
  }

  /** Nightly cron SR debt check — system (x-service-auth). */
  public async systemGetSrDebt(
    userId: string,
    today?: string,
  ): Promise<ProgressCronSrDebtResponse | null> {
    try {
      const qs = today ? `?userId=${userId}&today=${encodeURIComponent(today)}` : `?userId=${userId}`;
      return await this.fetchWithTimeout<ProgressCronSrDebtResponse>(
        `/v1/internal/progress/cron/sr-debt${qs}`,
        { headers: this.serviceHeaders() },
      );
    } catch {
      return null;
    }
  }

  /**
   * Nightly cron R5 / R7 insight inputs — system (x-service-auth). Read-only
   * aggregates over Progress-owned `wrong_answers` / `study_sessions`.
   */
  public async systemGetCronInsightInputs(
    userId: string,
    today: string,
  ): Promise<ProgressCronInsightInputsResponse | null> {
    try {
      return await this.fetchWithTimeout<ProgressCronInsightInputsResponse>(
        `/v1/internal/progress/cron/insight-inputs?userId=${userId}&today=${encodeURIComponent(today)}`,
        { headers: this.serviceHeaders() },
      );
    } catch {
      return null;
    }
  }

  /** Nightly cron candidate discovery — system (x-service-auth). */
  public async systemGetPriorityCandidates(
    today?: string,
  ): Promise<string[]> {
    try {
      const qs = today ? `?today=${encodeURIComponent(today)}` : "";
      const res = await this.fetchWithTimeout<ProgressPriorityCandidatesResponse>(
        `/v1/internal/progress/cron/candidates${qs}`,
        { headers: this.serviceHeaders() },
      );
      return res?.priorityUserIds ?? [];
    } catch {
      return [];
    }
  }


  private async fetchWithTimeout<T>(
    endpoint: string,
    options: RequestInit = {},
    authToken?: string,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `next-progress-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ...(options.headers as Record<string, string>),
    };
    // W0-C2 — correlation/causation/W3C trace headers for this BFF hop.
    Object.assign(headers, correlationHeadersFor({ lineage: await currentRequestLineage() }));

    if (authToken) {
      headers["Authorization"] = `Bearer ${authToken}`;
    }

    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        ...options,
        headers,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorJson = await response.json().catch(() => ({}));
        throw new Error(
          (errorJson as { error?: { message?: string } })?.error?.message ||
            `Progress API HTTP error: ${response.status}`,
        );
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  }

  // ==========================================
  // META
  // ==========================================

  public async getMeta(): Promise<ProgressMetaDto | null> {
    try {
      return await this.fetchWithTimeout<ProgressMetaDto>("/v1/meta");
    } catch {
      return null;
    }
  }

  // ==========================================
  // TOPIC PROGRESS
  // ==========================================

  public async getProgressOverview(authToken: string): Promise<UserProgressOverviewDto | null> {
    try {
      return await this.fetchWithTimeout<UserProgressOverviewDto>(
        "/v1/progress/overview",
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async listTopicProgress(authToken: string): Promise<TopicProgressDto[]> {
    try {
      return await this.fetchWithTimeout<TopicProgressDto[]>(
        "/v1/progress/topics",
        {},
        authToken,
      );
    } catch {
      return [];
    }
  }

  public async getTopicProgress(
    authToken: string,
    topicId: string,
  ): Promise<TopicProgressDto | null> {
    try {
      return await this.fetchWithTimeout<TopicProgressDto>(
        `/v1/progress/topics/${encodeURIComponent(topicId)}`,
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  /**
   * W4-R: `onCausalWrite` receives the validated `causal` position of a successful completion that created the topic's
   * review item (never called otherwise: no position, a malformed one, `isCompleted` not true, or a failed request). The
   * returned body never carries the position.
   */
  public async setTopicCompleted(
    authToken: string,
    topicId: string,
    onCausalWrite?: (token: CausalWriteToken) => void,
  ): Promise<SetTopicCompletedResponse | null> {
    try {
      const res = await this.fetchWithTimeout<WithCausalWrite<SetTopicCompletedResponse>>(
        `/v1/progress/topics/${encodeURIComponent(topicId)}/complete`,
        { method: "POST" },
        authToken,
      );
      if (res === null || typeof res !== "object") return res;
      const token = res.isCompleted === true ? causalWriteOf(res) : undefined;
      if (token !== undefined) onCausalWrite?.(token);
      return { topicId: res.topicId, isCompleted: res.isCompleted, srItemCreated: res.srItemCreated };
    } catch {
      return null;
    }
  }

  // ==========================================
  // WRONG ANSWERS
  // ==========================================

  public async listWrongAnswers(authToken: string): Promise<WrongAnswerListResponse | null> {
    try {
      return await this.fetchWithTimeout<WrongAnswerListResponse>(
        "/v1/wrong-answers",
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async getWrongAnswer(authToken: string, id: string): Promise<WrongAnswerDto | null> {
    try {
      return await this.fetchWithTimeout<WrongAnswerDto>(
        `/v1/wrong-answers/${encodeURIComponent(id)}`,
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  /**
   * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — bounded batch read (workbook retrieval
   * assembly). Failure → [].
   */
  public async listWrongAnswersByIds(authToken: string, ids: string[]): Promise<WrongAnswerDto[]> {
    if (ids.length === 0) return [];
    try {
      const res = await this.fetchWithTimeout<WrongAnswerListResponse>(
        `/v1/wrong-answers?ids=${encodeURIComponent(ids.join(","))}`,
        {},
        authToken,
      );
      return res?.items ?? [];
    } catch {
      return [];
    }
  }

  /**
   * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — set/clear a wrong answer's photo_path.
   * Throws on any failure (unreachable, 4xx, 5xx) so the photo Server Action
   * surfaces it — this preserves the pre-cutover throw-on-not-found behaviour
   * and guarantees NO silent Core fallback.
   */
  public async setWrongAnswerPhoto(
    authToken: string,
    id: string,
    photoPath: string | null,
  ): Promise<void> {
    await this.fetchWithTimeout<{ ok: boolean }>(
      `/v1/wrong-answers/${encodeURIComponent(id)}/photo`,
      { method: "PUT", body: JSON.stringify({ photoPath }) },
      authToken,
    );
  }

  /**
   * W4-R: `onCausalWrite` receives the validated `causal` position of a successful create (the auto-created review
   * item's event; never called otherwise: no position, a malformed one, no created id, or a failed request). The returned
   * body is `{ id }` only, never the position.
   */
  public async createWrongAnswer(
    authToken: string,
    input: CreateWrongAnswerRequest,
    onCausalWrite?: (token: CausalWriteToken) => void,
  ): Promise<{ id: string } | null> {
    try {
      const res = await this.fetchWithTimeout<WithCausalWrite<{ id: string }>>(
        "/v1/wrong-answers",
        { method: "POST", body: JSON.stringify(input) },
        authToken,
      );
      if (res === null || typeof res !== "object") return res;
      const token = typeof res.id === "string" && res.id.length > 0 ? causalWriteOf(res) : undefined;
      if (token !== undefined) onCausalWrite?.(token);
      return { id: res.id };
    } catch {
      return null;
    }
  }

  public async updateWrongAnswer(
    authToken: string,
    id: string,
    input: Omit<UpdateWrongAnswerRequest, "id">,
  ): Promise<boolean> {
    try {
      await this.fetchWithTimeout(
        `/v1/wrong-answers/${encodeURIComponent(id)}`,
        { method: "PUT", body: JSON.stringify({ ...input, id }) },
        authToken,
      );
      return true;
    } catch {
      return false;
    }
  }

  /**
   * W4-R: `onCausalWrite` receives the validated `causal` position of a successful delete that removed review items of
   * the learner (never called otherwise: no position, a malformed one, `ok` not true, or a failed request).
   */
  public async deleteWrongAnswer(
    authToken: string,
    id: string,
    onCausalWrite?: (token: CausalWriteToken) => void,
  ): Promise<boolean> {
    try {
      const res = await this.fetchWithTimeout<WithCausalWrite<{ ok: boolean }>>(
        `/v1/wrong-answers/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        authToken,
      );
      const token = res?.ok === true ? causalWriteOf(res) : undefined;
      if (token !== undefined) onCausalWrite?.(token);
      return true;
    } catch {
      return false;
    }
  }

  // ==========================================
  // REVIEWS (SPACED REPETITION)
  // ==========================================

  /**
   * PROGRESS-WORKBOOK-PHOTO-RESIDUAL-A — distinct topic ids of ACTIVE konu SR
   * items (workbook coverage-gap input). Failure → [].
   */
  public async getActiveReviewTopicIds(authToken: string): Promise<string[]> {
    try {
      const res = await this.fetchWithTimeout<ActiveReviewTopicIdsResponse>(
        "/v1/reviews/active-topic-ids",
        {},
        authToken,
      );
      return res?.topicIds ?? [];
    } catch {
      return [];
    }
  }

  public async getDueReviews(authToken: string, today?: string): Promise<DueReviewsSummaryDto | null> {
    try {
      const endpoint = today ? `/v1/reviews/due?today=${encodeURIComponent(today)}` : "/v1/reviews/due";
      return await this.fetchWithTimeout<DueReviewsSummaryDto>(
        endpoint,
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async submitReview(
    authToken: string,
    input: SubmitSrReviewRequest,
  ): Promise<WithCausalWrite<SubmitSrReviewResponse> | null> {
    try {
      // W4-R: the body may carry the additive `causal` position (read it with `causalWriteOf`).
      return await this.fetchWithTimeout<WithCausalWrite<SubmitSrReviewResponse>>(
        "/v1/reviews/submit",
        { method: "POST", body: JSON.stringify(input) },
        authToken,
      );
    } catch {
      return null;
    }
  }

  // ==========================================
  // STUDY SESSIONS
  // ==========================================

  public async listStudySessions(
    authToken: string,
    options?: { date?: string; taskId?: string; limit?: number },
  ): Promise<StudySessionDto[]> {
    try {
      const params = new URLSearchParams();
      if (options?.date) params.set("date", options.date);
      if (options?.taskId) params.set("taskId", options.taskId);
      if (options?.limit) params.set("limit", String(options.limit));

      const qs = params.toString() ? `?${params.toString()}` : "";
      return await this.fetchWithTimeout<StudySessionDto[]>(
        `/v1/study-sessions${qs}`,
        {},
        authToken,
      );
    } catch {
      return [];
    }
  }

  public async getTaskQuestionCount(authToken: string, taskId: string): Promise<number> {
    try {
      const res = await this.fetchWithTimeout<{ taskId: string; totalQuestions: number }>(
        `/v1/study-sessions/tasks/${encodeURIComponent(taskId)}/total-questions`,
        {},
        authToken,
      );
      return res?.totalQuestions ?? 0;
    } catch {
      return 0;
    }
  }

  public async getDailyActivity(
    authToken: string,
    through: string,
  ): Promise<Array<{ date: string; totalQuestions: number }>> {
    try {
      const res = await this.fetchWithTimeout<{ activity: Array<{ date: string; totalQuestions: number }> }>(
        `/v1/internal/progress/study-daily-activity?through=${through}`,
        {},
        authToken,
      );
      return res.activity;
    } catch {
      return [];
    }
  }

  public async getDaySessionTotals(authToken: string, date: string) {
    return this.fetchWithTimeout<import("@kpss/contracts").StudyDaySessionTotalsDto>(
      `/v1/internal/progress/day-session-totals?date=${date}`,
      {},
      authToken,
    );
  }

  public async getBatchTaskQuestionCounts(
    authToken: string,
    taskIds: string[],
  ): Promise<Record<string, number>> {
    if (taskIds.length === 0) return {};
    try {
      const res = await this.fetchWithTimeout<{ counts: Record<string, number> }>(
        "/v1/study-sessions/tasks/batch-total-questions",
        { method: "POST", body: JSON.stringify({ taskIds }) },
        authToken,
      );
      return res?.counts ?? {};
    } catch {
      return {};
    }
  }

  public async createStudySession(
    authToken: string,
    input: CreateStudySessionRequest,
  ): Promise<WithCausalWrite<CreateStudySessionResponse> | null> {
    try {
      return await this.fetchWithTimeout<WithCausalWrite<CreateStudySessionResponse>>(
        "/v1/study-sessions",
        { method: "POST", body: JSON.stringify(input) },
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async updateStudySession(
    authToken: string,
    id: string,
    input: Omit<CreateStudySessionRequest, "date">,
  ): Promise<WithCausalWrite<UpdateStudySessionResponse> | null> {
    try {
      return await this.fetchWithTimeout<WithCausalWrite<UpdateStudySessionResponse>>(
        `/v1/study-sessions/${encodeURIComponent(id)}`,
        { method: "PUT", body: JSON.stringify({ ...input, id }) },
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async deleteStudySession(
    authToken: string,
    id: string,
  ): Promise<WithCausalWrite<DeleteStudySessionResponse> | null> {
    try {
      return await this.fetchWithTimeout<WithCausalWrite<DeleteStudySessionResponse>>(
        `/v1/study-sessions/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        authToken,
      );
    } catch {
      return null;
    }
  }

  // ==========================================
  // BACKUP EXPORT & IMPORT
  // ==========================================



  public async exportProgress(authToken: string): Promise<ProgressBackupDto> {
    return await this.fetchWithTimeout<ProgressBackupDto>(
      "/v1/progress/export",
      {},
      authToken,
    );
  }

  public async importProgress(
    authToken: string,
    data: ProgressImportRequest,
  ): Promise<ProgressImportResponse> {
    return await this.fetchWithTimeout<ProgressImportResponse>(
      "/v1/progress/import",
      {
        method: "PUT",
        body: JSON.stringify(data),
      },
      authToken,
    );
  }
}

export const progressServiceClient = new ProgressServiceClient();
