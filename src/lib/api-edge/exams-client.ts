/**
 * @fileoverview Typed Edge Gateway Client for the Standalone Practice Exams service.
 *
 * Server-side only — the browser never learns the physical Exams URL or the
 * internal Core -> Exams pair credential. Read failures return null / [] (the consumer shows an
 * empty/error state). CRUD helpers return null/false on failure.
 */

import "server-only";
import { HEADER_REQUEST_ID, causalWriteOf, type CausalWriteToken, type WithCausalWrite } from "@kpss/contracts";
import { correlationHeadersFor } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";
import type {
  CreateExamRequest,
  ExamDto,
  ExamListResponse,
  ExamsAiContextDto,
  ExamsBackupDto,
  ExamsImportRequest,
  ExamsImportResponse,
  ExamsMetaDto,
  ExamsTrendInputsResponse,
  UpdateExamRequest,
} from "@kpss/contracts";

export interface ExamsServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  serviceSecret?: string;
}

interface RequestOptions extends RequestInit {
  authToken?: string;
  /** Use the Core -> Exams pair credential instead of a user JWT. */
  system?: boolean;
}

export class ExamsServiceClient {
  private readonly explicitBaseUrl?: string;
  private readonly explicitSecret?: string;
  private readonly timeoutMs: number;

  constructor(options?: ExamsServiceClientOptions) {
    this.explicitBaseUrl = options?.baseUrl;
    this.explicitSecret = options?.serviceSecret;
    this.timeoutMs = options?.timeoutMs ?? 4000;
  }

  /** Resolved per call: a constructor override wins, otherwise the current env. */
  private get baseUrl(): string {
    return (
      this.explicitBaseUrl ??
      process.env.EXAMS_API_BASE_URL ??
      "http://127.0.0.1:3007"
    ).replace(/\/$/, "");
  }

  private get serviceSecret(): string | undefined {
    return this.explicitSecret ?? process.env.EXAMS_SERVICE_SECRET;
  }

  private async call<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
    const { authToken, system, ...init } = options;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      [HEADER_REQUEST_ID]: `next-exams-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ...(init.headers as Record<string, string>),
    };
    // W0-C2 — correlation/causation/W3C trace headers for this BFF hop.
    Object.assign(headers, correlationHeadersFor({ lineage: await currentRequestLineage() }));

    if (system) {
      if (!this.serviceSecret) {
        throw new Error("ExamsServiceClient: system call requires EXAMS_SERVICE_SECRET.");
      }
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
    } else if (authToken) {
      headers.Authorization = authToken.startsWith("Bearer ") ? authToken : `Bearer ${authToken}`;
    }

    try {
      const res = await fetch(`${this.baseUrl}${endpoint}`, {
        ...init,
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`Exams API ${res.status} for ${endpoint}: ${text || res.statusText}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- meta / CRUD (unchanged surface; failure → null/[]/false) ----

  public async getMeta(): Promise<ExamsMetaDto | null> {
    try {
      return await this.call<ExamsMetaDto>("/v1/meta");
    } catch {
      return null;
    }
  }

  public async listExams(
    authToken: string,
    options?: { limit?: number; offset?: number },
  ): Promise<ExamListResponse | null> {
    try {
      const params = new URLSearchParams();
      if (options?.limit) params.set("limit", String(options.limit));
      if (options?.offset) params.set("offset", String(options.offset));
      const qs = params.toString() ? `?${params.toString()}` : "";
      return await this.call<ExamListResponse>(`/v1/exams${qs}`, { authToken });
    } catch {
      return null;
    }
  }

  public async getExam(authToken: string, id: string): Promise<ExamDto | null> {
    try {
      return await this.call<ExamDto>(`/v1/exams/${encodeURIComponent(id)}`, { authToken });
    } catch {
      return null;
    }
  }

  public async createExam(
    authToken: string,
    payload: CreateExamRequest,
  ): Promise<WithCausalWrite<{ id: string }> | null> {
    try {
      // W4-R: the body may carry the additive `causal` position (read it with `causalWriteOf`).
      return await this.call<WithCausalWrite<{ id: string }>>("/v1/exams", {
        method: "POST",
        body: JSON.stringify(payload),
        authToken,
      });
    } catch {
      return null;
    }
  }

  /** W4-R: `onCausalWrite` receives the validated `causal` position of a successful update (never called otherwise). */
  public async updateExam(
    authToken: string,
    id: string,
    payload: UpdateExamRequest,
    onCausalWrite?: (token: CausalWriteToken) => void,
  ): Promise<boolean> {
    try {
      const res = await this.call<WithCausalWrite<{ success: boolean }>>(`/v1/exams/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
        authToken,
      });
      const success = res?.success ?? false;
      const token = success ? causalWriteOf(res) : undefined;
      if (token !== undefined) onCausalWrite?.(token);
      return success;
    } catch {
      return false;
    }
  }

  /** W4-R: `onCausalWrite` receives the validated `causal` position of a successful delete (never called otherwise). */
  public async deleteExam(authToken: string, id: string, onCausalWrite?: (token: CausalWriteToken) => void): Promise<boolean> {
    try {
      const res = await this.call<WithCausalWrite<{ success: boolean }>>(`/v1/exams/${encodeURIComponent(id)}`, {
        method: "DELETE",
        authToken,
      });
      const success = res?.success ?? false;
      const token = success ? causalWriteOf(res) : undefined;
      if (token !== undefined) onCausalWrite?.(token);
      return success;
    } catch {
      return false;
    }
  }

  // ---- backup export / import (EXAMS-RESIDUAL-SERVICE-SEAM-A) ----

  /** Full user-owned Exams backup slice. Throws on failure (backup must fail loud). */
  public async exportBackup(authToken: string): Promise<ExamsBackupDto> {
    return this.call<ExamsBackupDto>("/v1/exams/export", { authToken });
  }

  /** Restore the user-owned Exams slice (one Exams-DB transaction). Throws on failure. */
  public async importBackup(
    authToken: string,
    data: ExamsImportRequest,
  ): Promise<ExamsImportResponse> {
    return this.call<ExamsImportResponse>("/v1/exams/import", {
      method: "PUT",
      body: JSON.stringify(data),
      authToken,
    });
  }

  // ---- internal (cron / AI context — x-service-auth) ----

  /** Nightly cron R2/R3 (`evaluateExamTrendRule`) inputs. Failure → empty. */
  public async systemGetTrendInputs(userId: string): Promise<ExamsTrendInputsResponse> {
    try {
      return await this.call<ExamsTrendInputsResponse>(
        `/v1/internal/exams/trend-inputs?userId=${encodeURIComponent(userId)}`,
        { system: true },
      );
    } catch {
      return { subjects: [] };
    }
  }

  /** AI Coach context recent-exams slice. Failure → empty. */
  public async systemGetAiContext(userId: string, limit = 5): Promise<ExamsAiContextDto> {
    try {
      return await this.call<ExamsAiContextDto>(
        `/v1/internal/exams/ai-context?userId=${encodeURIComponent(userId)}&limit=${limit}`,
        { system: true },
      );
    } catch {
      return { recentExams: [] };
    }
  }
}

export const examsServiceClient = new ExamsServiceClient();
