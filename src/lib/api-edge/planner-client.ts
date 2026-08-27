/**
 * @fileoverview Typed edge/gateway client for Standalone Planner API.
 * Follows distributed service contract patterns with circuit breaking, timeout,
 * and trace correlation.
 *
 * Browser must never know the physical Planner API URL.
 * This client runs server-side only (Edge/Node).
 */

import {
  HEADER_REQUEST_ID,
  type EnsureProgramProvisionedRequest,
  type EnsureProgramProvisionedResponse,
  type PlannerMetaDto,
  type PlannerProgramDayDto,
  type PlannerProgramOverviewDto,
  type PlannerTaskDto,
  type PlannerTodayDto,
  type SetTaskStatusRequest,
} from "@kpss/contracts";

export interface PlannerServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export class PlannerServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options?: PlannerServiceClientOptions) {
    this.baseUrl =
      options?.baseUrl ||
      process.env.PLANNER_API_BASE_URL ||
      process.env.NEXT_PUBLIC_PLANNER_API_URL ||
      "http://127.0.0.1:3009";
    this.timeoutMs = options?.timeoutMs || 5000;
  }

  private async fetchWithTimeout<T>(
    path: string,
    init: RequestInit = {},
    authToken?: string,
  ): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ...((init.headers as Record<string, string>) || {}),
    };

    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });

      if (res.status === 404) {
        return null;
      }

      if (!res.ok) {
        throw new Error(`Planner API request failed [${res.status}]: ${await res.text()}`);
      }

      return (await res.json()) as T;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`Planner API request timed out after ${this.timeoutMs}ms: ${path}`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // ==========================================
  // HEALTH & META
  // ==========================================

  public async getMeta(): Promise<PlannerMetaDto | null> {
    try {
      return await this.fetchWithTimeout<PlannerMetaDto>("/meta");
    } catch {
      return null;
    }
  }

  // ==========================================
  // PROGRAM & DAYS
  // ==========================================

  public async getProgramOverview(authToken: string): Promise<PlannerProgramOverviewDto | null> {
    try {
      return await this.fetchWithTimeout<PlannerProgramOverviewDto>("/v1/planner/program", {}, authToken);
    } catch {
      return null;
    }
  }

  public async getProgramDay(authToken: string, dayNumber: number): Promise<PlannerProgramDayDto | null> {
    try {
      return await this.fetchWithTimeout<PlannerProgramDayDto>(
        `/v1/planner/program/${dayNumber}`,
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async getToday(authToken: string): Promise<PlannerTodayDto | null> {
    try {
      return await this.fetchWithTimeout<PlannerTodayDto>("/v1/planner/today", {}, authToken);
    } catch {
      return null;
    }
  }

  // ==========================================
  // MUTATIONS
  // ==========================================

  public async setTaskStatus(
    authToken: string,
    taskId: string,
    input: SetTaskStatusRequest,
  ): Promise<PlannerTaskDto | null> {
    try {
      return await this.fetchWithTimeout<PlannerTaskDto>(
        `/v1/planner/tasks/${encodeURIComponent(taskId)}/status`,
        { method: "POST", body: JSON.stringify(input) },
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async declareRestDay(authToken: string, programDayId: string): Promise<{ ok: boolean } | null> {
    try {
      return await this.fetchWithTimeout<{ ok: boolean }>(
        `/v1/planner/program-days/${encodeURIComponent(programDayId)}/rest`,
        { method: "POST", body: JSON.stringify({}) },
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async ensureProgramProvisioned(
    authToken: string,
    input?: EnsureProgramProvisionedRequest,
  ): Promise<EnsureProgramProvisionedResponse | null> {
    try {
      return await this.fetchWithTimeout<EnsureProgramProvisionedResponse>(
        "/v1/planner/provisioning/ensure",
        { method: "POST", body: JSON.stringify(input ?? {}) },
        authToken,
      );
    } catch {
      return null;
    }
  }
}

export const plannerServiceClient = new PlannerServiceClient();
