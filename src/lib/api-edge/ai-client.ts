import "server-only";

/**
 * @fileoverview API Edge / Gateway Client adapter for AI API service.
 * Resilient proxy seam with bounded timeouts, request correlation, streaming, and failure isolation.
 */

import {
  type AiChatRequest,
  type AiChatResponse,
  type AiCoachMessageDto,
  type AiCoachThreadDto,
  type AiCoachUsageRecordDto,
  type AiHealthResponse,
  type AiMetaDto,
  type AiRateLimitStatusDto,
  type AiThreadMessagesResponse,
  type AiUsageSummaryDto,
  type AppendAiMessageRequest,
  type ConsumeAiRateLimitRequest,
  type CreateAiThreadRequest,
  type RecordAiUsageRequest,
  type UpdateAiThreadRequest,
} from "@kpss/contracts";
import { correlationHeadersFor, type RequestCorrelationInput } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";

export interface AiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  serviceSecret?: string;
}

export class AiServiceClient {
  private readonly explicitBaseUrl?: string;
  private readonly explicitServiceSecret?: string;
  private readonly timeoutMs: number;

  constructor(options?: AiClientOptions) {
    this.explicitBaseUrl = options?.baseUrl;
    this.explicitServiceSecret = options?.serviceSecret;
    this.timeoutMs = options?.timeoutMs ?? 60_000;
  }

  private get baseUrl(): string {
    return (this.explicitBaseUrl ?? process.env.AI_API_BASE_URL ?? "http://localhost:3002").replace(/\/$/, "");
  }

  private get serviceSecret(): string | undefined {
    return this.explicitServiceSecret ?? process.env.AI_SERVICE_SECRET;
  }

  /**
   * Fetches AI API metadata with failure isolation.
   */
  public async getMeta(correlation?: RequestCorrelationInput): Promise<AiMetaDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);

      const res = await fetch(`${this.baseUrl}/v1/meta`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as AiMetaDto;
    } catch {
      return null;
    }
  }

  /**
   * Checks liveness of AI API service.
   */
  public async checkLive(correlation?: RequestCorrelationInput): Promise<AiHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);

      const res = await fetch(`${this.baseUrl}/health/live`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as AiHealthResponse;
    } catch {
      return null;
    }
  }

  /**
   * Checks readiness of AI API service.
   */
  public async checkReady(correlation?: RequestCorrelationInput): Promise<AiHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);

      const res = await fetch(`${this.baseUrl}/health/ready`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as AiHealthResponse;
    } catch {
      return null;
    }
  }

  /**
   * Executes non-streaming chat request with fail-closed token forwarding.
   */
  public async chat(
    token: string,
    request: AiChatRequest,
    correlation?: RequestCorrelationInput
  ): Promise<AiChatResponse | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...request, stream: false }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as AiChatResponse;
    } catch {
      return null;
    }
  }

  /**
   * Executes streaming chat request via NDJSON forwarding.
   */
  public async chatStream(
    token: string,
    request: AiChatRequest,
    onToken: (delta: string) => void,
    correlation?: RequestCorrelationInput
  ): Promise<AiChatResponse | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...request, stream: true }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok || !res.body) return null;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalResult: AiChatResponse | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          try {
            const event = JSON.parse(trimmed);
            if (event.type === "token" && typeof event.text === "string") {
              onToken(event.text);
            } else if (event.type === "done") {
              finalResult = {
                content: event.content,
                provider: event.provider,
                model: event.model,
                latencyMs: event.latencyMs ?? 0,
                usage: event.usage,
                invocations: event.invocations,
              };
            }
          } catch {
            // Ignore partial parse error
          }
        }
      }

      return finalResult;
    } catch {
      return null;
    }
  }

  // ==========================================================================
  // THREAD PERSISTENCE (AI-PERSISTENCE-DB-FOUNDATION-A)
  // ==========================================================================

  public async createThread(
    authToken: string,
    title?: string,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachThreadDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const body: CreateAiThreadRequest = { title };
      const res = await fetch(`${this.baseUrl}/v1/threads`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });

      if (!res.ok) return null;
      return (await res.json()) as AiCoachThreadDto;
    } catch {
      return null;
    }
  }

  public async listThreads(
    authToken: string,
    options?: { limit?: number; cursor?: string },
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachThreadDto[] | null> {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const params = new URLSearchParams();
      if (options?.limit) params.set("limit", String(options.limit));
      if (options?.cursor) params.set("cursor", options.cursor);

      const qs = params.toString();
      const url = qs ? `${this.baseUrl}/v1/threads?${qs}` : `${this.baseUrl}/v1/threads`;

      const res = await fetch(url, { method: "GET", headers });
      if (!res.ok) return null;

      const data = (await res.json()) as { threads: AiCoachThreadDto[] };
      return data.threads;
    } catch {
      return null;
    }
  }

  public async getThread(
    authToken: string,
    threadId: string,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachThreadDto | null> {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const res = await fetch(`${this.baseUrl}/v1/threads/${threadId}`, { method: "GET", headers });
      if (!res.ok) return null;
      return (await res.json()) as AiCoachThreadDto;
    } catch {
      return null;
    }
  }

  public async updateThread(
    authToken: string,
    threadId: string,
    title: string,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachThreadDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const body: UpdateAiThreadRequest = { title };
      const res = await fetch(`${this.baseUrl}/v1/threads/${threadId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify(body),
      });

      if (!res.ok) return null;
      return (await res.json()) as AiCoachThreadDto;
    } catch {
      return null;
    }
  }

  public async deleteThread(
    authToken: string,
    threadId: string,
    correlation?: RequestCorrelationInput
  ): Promise<boolean> {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const res = await fetch(`${this.baseUrl}/v1/threads/${threadId}`, {
        method: "DELETE",
        headers,
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async listThreadMessages(
    authToken: string,
    threadId: string,
    options?: { limit?: number; cursor?: string },
    correlation?: RequestCorrelationInput
  ): Promise<AiThreadMessagesResponse | null> {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const params = new URLSearchParams();
      if (options?.limit) params.set("limit", String(options.limit));
      if (options?.cursor) params.set("cursor", options.cursor);

      const qs = params.toString();
      const url = qs
        ? `${this.baseUrl}/v1/threads/${threadId}/messages?${qs}`
        : `${this.baseUrl}/v1/threads/${threadId}/messages`;

      const res = await fetch(url, { method: "GET", headers });
      if (!res.ok) return null;
      return (await res.json()) as AiThreadMessagesResponse;
    } catch {
      return null;
    }
  }

  public async appendThreadMessage(
    authToken: string,
    threadId: string,
    payload: AppendAiMessageRequest,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachMessageDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const res = await fetch(`${this.baseUrl}/v1/threads/${threadId}/messages`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok) return null;
      return (await res.json()) as AiCoachMessageDto;
    } catch {
      return null;
    }
  }

  // ==========================================================================
  // SYSTEM / INTERNAL OPERATIONS (x-service-auth)
  // ==========================================================================

  public async systemRecordUsage(
    payload: RecordAiUsageRequest,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachUsageRecordDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const res = await fetch(`${this.baseUrl}/v1/internal/ai/usage`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok) return null;
      return (await res.json()) as AiCoachUsageRecordDto;
    } catch {
      return null;
    }
  }

  public async systemGetUsageSummary(
    userId: string,
    options?: { since?: Date },
    correlation?: RequestCorrelationInput
  ): Promise<AiUsageSummaryDto | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const params = new URLSearchParams({ userId });
      if (options?.since) params.set("since", options.since.toISOString());

      const res = await fetch(`${this.baseUrl}/v1/internal/ai/usage-summary?${params.toString()}`, {
        method: "GET",
        headers,
      });

      if (!res.ok) return null;
      return (await res.json()) as AiUsageSummaryDto;
    } catch {
      return null;
    }
  }

  public async systemConsumeRateLimit(
    payload: ConsumeAiRateLimitRequest,
    correlation?: RequestCorrelationInput
  ): Promise<AiRateLimitStatusDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const res = await fetch(`${this.baseUrl}/v1/internal/ai/rate-limit`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok) return null;
      return (await res.json()) as AiRateLimitStatusDto;
    } catch {
      return null;
    }
  }

  public async systemCreateThread(
    userId: string,
    title?: string,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachThreadDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const res = await fetch(`${this.baseUrl}/v1/internal/ai/threads`, {
        method: "POST",
        headers,
        body: JSON.stringify({ userId, title }),
      });

      if (!res.ok) return null;
      return (await res.json()) as AiCoachThreadDto;
    } catch {
      return null;
    }
  }

  public async systemListThreads(
    userId: string,
    options?: { limit?: number; cursor?: string },
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachThreadDto[] | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const params = new URLSearchParams({ userId });
      if (options?.limit) params.set("limit", String(options.limit));
      if (options?.cursor) params.set("cursor", options.cursor);

      const res = await fetch(`${this.baseUrl}/v1/internal/ai/threads?${params.toString()}`, {
        method: "GET",
        headers,
      });

      if (!res.ok) return null;
      const data = (await res.json()) as { threads: AiCoachThreadDto[] };
      return data.threads;
    } catch {
      return null;
    }
  }

  public async systemGetThread(
    userId: string,
    threadId: string,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachThreadDto | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const params = new URLSearchParams({ userId });
      const res = await fetch(`${this.baseUrl}/v1/internal/ai/threads/${threadId}?${params.toString()}`, {
        method: "GET",
        headers,
      });

      if (!res.ok) return null;
      return (await res.json()) as AiCoachThreadDto;
    } catch {
      return null;
    }
  }

  public async systemDeleteThread(
    userId: string,
    threadId: string,
    correlation?: RequestCorrelationInput
  ): Promise<boolean> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const params = new URLSearchParams({ userId });
      const res = await fetch(`${this.baseUrl}/v1/internal/ai/threads/${threadId}?${params.toString()}`, {
        method: "DELETE",
        headers,
      });

      return res.ok;
    } catch {
      return false;
    }
  }

  public async systemGetThreadMessages(
    userId: string,
    threadId: string,
    options?: { limit?: number; cursor?: string },
    correlation?: RequestCorrelationInput
  ): Promise<AiThreadMessagesResponse | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const params = new URLSearchParams({ userId });
      if (options?.limit) params.set("limit", String(options.limit));
      if (options?.cursor) params.set("cursor", options.cursor);

      const res = await fetch(`${this.baseUrl}/v1/internal/ai/threads/${threadId}/messages?${params.toString()}`, {
        method: "GET",
        headers,
      });

      if (!res.ok) return null;
      return (await res.json()) as AiThreadMessagesResponse;
    } catch {
      return null;
    }
  }

  public async systemAppendThreadMessage(
    userId: string,
    threadId: string,
    payload: AppendAiMessageRequest,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachMessageDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const res = await fetch(`${this.baseUrl}/v1/internal/ai/threads/${threadId}/messages`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...payload, userId }),
      });

      if (!res.ok) return null;
      return (await res.json()) as AiCoachMessageDto;
    } catch {
      return null;
    }
  }

  /**
   * Safe execution wrapper: if AI API is unreachable, falls back to fallback value
   * without cascading error into Core study workflows.
   */
  public async executeSafe<T>(
    operation: () => Promise<T>,
    fallbackValue: T
  ): Promise<T> {
    try {
      return await operation();
    } catch {
      return fallbackValue;
    }
  }
}

export const aiServiceClient = new AiServiceClient();
