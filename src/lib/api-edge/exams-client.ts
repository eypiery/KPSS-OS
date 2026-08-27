/**
 * @fileoverview Typed Edge Gateway Client for Standalone Practice Exams Service.
 * Connects Next.js Server Components / Actions to Exams API on port 3007 (or configured URL).
 */

import type {
  CreateExamRequest,
  ExamDto,
  ExamListResponse,
  ExamsMetaDto,
  UpdateExamRequest,
} from "@kpss/contracts";

export class ExamsServiceClient {
  private baseUrl: string;
  private timeoutMs: number;

  constructor(options?: { baseUrl?: string; timeoutMs?: number }) {
    this.baseUrl = (
      options?.baseUrl ||
      process.env.EXAMS_API_BASE_URL ||
      "http://127.0.0.1:3007"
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
          `Exams API error (${response.status}): ${errorText || response.statusText}`,
        );
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  public async getMeta(): Promise<ExamsMetaDto | null> {
    try {
      return await this.fetchWithTimeout<ExamsMetaDto>("/v1/meta");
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
      return await this.fetchWithTimeout<ExamListResponse>(
        `/v1/exams${qs}`,
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async getExam(authToken: string, id: string): Promise<ExamDto | null> {
    try {
      return await this.fetchWithTimeout<ExamDto>(
        `/v1/exams/${encodeURIComponent(id)}`,
        {},
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async createExam(
    authToken: string,
    payload: CreateExamRequest,
  ): Promise<{ id: string } | null> {
    try {
      return await this.fetchWithTimeout<{ id: string }>(
        "/v1/exams",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        authToken,
      );
    } catch {
      return null;
    }
  }

  public async updateExam(
    authToken: string,
    id: string,
    payload: UpdateExamRequest,
  ): Promise<boolean> {
    try {
      const res = await this.fetchWithTimeout<{ success: boolean }>(
        `/v1/exams/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        },
        authToken,
      );
      return res?.success ?? false;
    } catch {
      return false;
    }
  }

  public async deleteExam(authToken: string, id: string): Promise<boolean> {
    try {
      const res = await this.fetchWithTimeout<{ success: boolean }>(
        `/v1/exams/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        },
        authToken,
      );
      return res?.success ?? false;
    } catch {
      return false;
    }
  }
}

export const examsServiceClient = new ExamsServiceClient();
