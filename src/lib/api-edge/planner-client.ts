/**
 * @fileoverview Typed edge/gateway client for the Standalone Planner API.
 *
 * This is the ONLY normal Next -> Planner transport. Server-side only; the
 * browser never learns the physical Planner API URL. Read failures throw
 * `PlannerServiceUnavailableError` (never a Core fallback, never mock data);
 * a genuine 404 returns null.
 */

import "server-only";

import {
  HEADER_REQUEST_ID,
  type EnsureProgramProvisionedRequest,
  type EnsureProgramProvisionedResponse,
  type PlannerAppendTaskRequest,
  type PlannerCarryBlockedTaskDto,
  type PlannerCarryBlockedTasksResponse,
  type PlannerDayMetricsInputDto,
  type PlannerDayStateDto,
  type PlannerDayStatesResponse,
  type PlannerMetaDto,
  type PlannerPendingClosureDto,
  type PlannerPendingClosuresResponse,
  type PlannerProgramDayDto,
  type PlannerProgramExportDto,
  type PlannerProgramImportResponse,
  type PlannerProgramOverviewDto,
  type PlannerRangeSummaryDto,
  type PlannerRangeTaskDto,
  type PlannerRangeTasksResponse,
  type PlannerReconcileTasksResponse,
  type PlannerTaskDto,
  type PlannerTodayDto,
  type SetTaskStatusRequest,
  type WithCausalWrite,
} from "@kpss/contracts";
import { correlationHeadersFor } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";

export class PlannerServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlannerServiceUnavailableError";
  }
}

export interface PlannerServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  /** Server-only Core -> Planner pair credential for internal system routes. */
  serviceSecret?: string;
}

interface CallOptions {
  method?: "GET" | "POST";
  body?: unknown;
  /** User JWT — forwarded as Bearer. */
  authToken?: string;
  /** Use the Core -> Planner pair credential + explicit userId (system only). */
  system?: boolean;
}

export class PlannerServiceClient {
  private readonly explicitBaseUrl?: string;
  private readonly explicitServiceSecret?: string;
  private readonly timeoutMs: number;

  constructor(options?: PlannerServiceClientOptions) {
    this.explicitBaseUrl = options?.baseUrl;
    this.explicitServiceSecret = options?.serviceSecret;
    this.timeoutMs = options?.timeoutMs ?? 5000;
  }

  /**
   * Resolved per call: a constructor override wins, otherwise the current env.
   * Reading env lazily keeps the module-level singleton usable in tests that
   * only learn the service URL after an in-process server binds a port.
   */
  private get baseUrl(): string {
    return (
      this.explicitBaseUrl ??
      process.env.PLANNER_API_BASE_URL ??
      "http://127.0.0.1:3009"
    ).replace(/\/$/, "");
  }

  private get serviceSecret(): string | undefined {
    return this.explicitServiceSecret ?? process.env.PLANNER_SERVICE_SECRET;
  }

  private async call<T>(path: string, opts: CallOptions = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `next-planner-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    // W0-C2 — attach the current BFF operation's correlation/causation/W3C
    // trace headers (propagated unchanged from the inbound request, or a fresh
    // synthetic root for a non-request/background call). Overwrites x-request-id
    // with a fresh per-hop id.
    Object.assign(headers, correlationHeadersFor({ lineage: await currentRequestLineage() }));
    if (opts.system) {
      if (!this.serviceSecret) {
        throw new Error("PlannerServiceClient: system call requires PLANNER_SERVICE_SECRET.");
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
        if (res.status >= 500 || res.status === 502 || res.status === 503 || res.status === 504) {
          throw new PlannerServiceUnavailableError(`Planner API ${res.status} for ${path}: ${text}`);
        }
        throw new Error(`Planner API ${res.status} for ${path}: ${text}`);
      }

      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof PlannerServiceUnavailableError) throw err;
      if (err instanceof Error && (err.name === "AbortError" || err.name === "TypeError")) {
        throw new PlannerServiceUnavailableError(`Planner API unreachable for ${path}: ${err.message}`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async getMeta(): Promise<PlannerMetaDto | null> {
    try {
      return await this.call<PlannerMetaDto>("/meta");
    } catch {
      return null;
    }
  }

  // ---- user reads ----

  getProgramOverview(authToken: string): Promise<PlannerProgramOverviewDto> {
    return this.call<PlannerProgramOverviewDto>("/v1/planner/program", { authToken });
  }

  async getProgramDay(authToken: string, dayNumber: number): Promise<PlannerProgramDayDto | null> {
    try {
      return await this.call<PlannerProgramDayDto>(`/v1/planner/program/${dayNumber}`, { authToken });
    } catch (err) {
      if (err instanceof Error && /Planner API 404/.test(err.message)) return null;
      throw err;
    }
  }

  getToday(authToken: string): Promise<PlannerTodayDto> {
    return this.call<PlannerTodayDto>("/v1/planner/today", { authToken });
  }

  getRangeSummary(authToken: string, from: string, to: string): Promise<PlannerRangeSummaryDto> {
    return this.call<PlannerRangeSummaryDto>(
      `/v1/planner/range-summary?from=${from}&to=${to}`,
      { authToken },
    );
  }

  async getRangeTasks(authToken: string, from: string, to: string): Promise<PlannerRangeTaskDto[]> {
    const res = await this.call<PlannerRangeTasksResponse>(
      `/v1/planner/range-tasks?from=${from}&to=${to}`,
      { authToken },
    );
    return res.tasks;
  }

  exportProgram(authToken: string): Promise<PlannerProgramExportDto> {
    return this.call<PlannerProgramExportDto>("/v1/planner/export", { authToken });
  }

  // ---- user mutations ----

  /** W4-R: the body may carry the additive `causal` position (read it with `causalWriteOf`, never trust it unvalidated). */
  setTaskStatus(
    authToken: string,
    taskId: string,
    input: SetTaskStatusRequest,
  ): Promise<WithCausalWrite<PlannerTaskDto>> {
    return this.call<WithCausalWrite<PlannerTaskDto>>(`/v1/planner/tasks/${encodeURIComponent(taskId)}/status`, {
      method: "POST",
      authToken,
      body: input,
    });
  }

  /** W4-R: the body may carry the additive `causal` position. */
  declareRestDay(authToken: string, programDayId: string): Promise<WithCausalWrite<{ ok: boolean }>> {
    return this.call<WithCausalWrite<{ ok: boolean }>>(
      `/v1/planner/program-days/${encodeURIComponent(programDayId)}/rest`,
      { method: "POST", authToken, body: {} },
    );
  }

  ensureProgramProvisioned(
    authToken: string,
    input?: EnsureProgramProvisionedRequest,
  ): Promise<EnsureProgramProvisionedResponse> {
    return this.call<EnsureProgramProvisionedResponse>("/v1/planner/provisioning/ensure", {
      method: "POST",
      authToken,
      body: input ?? {},
    });
  }

  /** W4-R: the body may carry the additive `causal` position (read it with `causalWriteOf`, never trust it unvalidated). */
  appendTask(authToken: string, input: PlannerAppendTaskRequest): Promise<WithCausalWrite<PlannerTaskDto>> {
    return this.call<WithCausalWrite<PlannerTaskDto>>("/v1/planner/tasks/append", {
      method: "POST",
      authToken,
      body: input,
    });
  }

  importProgram(authToken: string, days: PlannerProgramDayDto[]): Promise<PlannerProgramImportResponse> {
    return this.call<PlannerProgramImportResponse>("/v1/planner/import", {
      method: "POST",
      authToken,
      body: { days },
    });
  }

  reconcileTasks(authToken: string, taskIds: string[]): Promise<PlannerReconcileTasksResponse> {
    return this.call<PlannerReconcileTasksResponse>("/v1/planner/tasks/reconcile", {
      method: "POST",
      authToken,
      body: { taskIds },
    });
  }

  getDayMetricsInput(authToken: string, date: string): Promise<PlannerDayMetricsInputDto> {
    return this.call<PlannerDayMetricsInputDto>(`/v1/planner/days/${date}/metrics-input`, { authToken });
  }

  async getDayStates(authToken: string, through: string): Promise<PlannerDayStateDto[]> {
    const res = await this.call<PlannerDayStatesResponse>(
      `/v1/planner/day-states?through=${through}`,
      { authToken },
    );
    return res.states;
  }

  // ---- internal (system / cron) — x-service-auth + explicit userId ----

  systemGetToday(userId: string): Promise<PlannerTodayDto> {
    return this.call<PlannerTodayDto>(`/v1/planner/today?userId=${userId}`, { system: true });
  }

  systemGetProgramOverview(userId: string): Promise<PlannerProgramOverviewDto> {
    return this.call<PlannerProgramOverviewDto>(`/v1/planner/program?userId=${userId}`, {
      system: true,
    });
  }

  systemGetRangeSummary(userId: string, from: string, to: string): Promise<PlannerRangeSummaryDto> {
    return this.call<PlannerRangeSummaryDto>(
      `/v1/planner/range-summary?from=${from}&to=${to}&userId=${userId}`,
      { system: true },
    );
  }

  systemReconcileTasks(userId: string, taskIds: string[]): Promise<PlannerReconcileTasksResponse> {
    return this.call<PlannerReconcileTasksResponse>("/v1/planner/tasks/reconcile", {
      method: "POST",
      system: true,
      body: { userId, taskIds },
    });
  }

  systemGetDayMetricsInput(userId: string, date: string): Promise<PlannerDayMetricsInputDto> {
    return this.call<PlannerDayMetricsInputDto>(
      `/v1/planner/days/${date}/metrics-input?userId=${userId}`,
      { system: true },
    );
  }

  async systemGetDayStates(userId: string, through: string): Promise<PlannerDayStateDto[]> {
    const res = await this.call<PlannerDayStatesResponse>(
      `/v1/planner/day-states?through=${through}&userId=${userId}`,
      { system: true },
    );
    return res.states;
  }

  systemCarryover(userId: string, closingDate: string): Promise<{ carriedCount: number }> {
    return this.call<{ carriedCount: number }>(
      `/v1/internal/planner/closing/${closingDate}/carryover`,
      { method: "POST", system: true, body: { userId } },
    );
  }

  systemSeal(userId: string, closingDate: string): Promise<{ sealed: boolean }> {
    return this.call<{ sealed: boolean }>(`/v1/internal/planner/closing/${closingDate}/seal`, {
      method: "POST",
      system: true,
      body: { userId },
    });
  }

  systemAppendTask(userId: string, input: PlannerAppendTaskRequest): Promise<PlannerTaskDto> {
    return this.call<PlannerTaskDto>("/v1/planner/tasks/append", {
      method: "POST",
      system: true,
      body: { userId, ...input },
    });
  }

  async systemGetPendingClosures(
    perUserLimit: number,
    totalLimit: number,
  ): Promise<PlannerPendingClosureDto[]> {
    const res = await this.call<PlannerPendingClosuresResponse>(
      `/v1/internal/planner/pending-closures?perUserLimit=${perUserLimit}&totalLimit=${totalLimit}`,
      { system: true },
    );
    return res.items;
  }

  async systemGetCarryBlockedTasks(userId: string): Promise<PlannerCarryBlockedTaskDto[]> {
    const res = await this.call<PlannerCarryBlockedTasksResponse>(
      `/v1/planner/carry-blocked-tasks?userId=${userId}`,
      { system: true },
    );
    return res.tasks;
  }

  async systemGetRangeTasks(userId: string, from: string, to: string): Promise<PlannerRangeTaskDto[]> {
    const res = await this.call<PlannerRangeTasksResponse>(
      `/v1/planner/range-tasks?from=${from}&to=${to}&userId=${userId}`,
      { system: true },
    );
    return res.tasks;
  }
}

export const plannerServiceClient = new PlannerServiceClient();
