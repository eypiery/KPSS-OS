import "server-only";

/**
 * @fileoverview API Edge / Gateway Client adapter for AI API service.
 * Resilient proxy seam with bounded timeouts, request correlation, streaming, and failure isolation.
 */

import {
  AI_COACH_ASK_ROUTE_PATH,
  isAiCoachAskStreamEvent,
  type AiCoachAskDoneEvent,
  type AiCoachAskRequest,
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
import { DomainError } from "@/application/safe-error";
import {
  AiInvalidMessageError,
  AiNotAuthenticatedError,
  AiProviderInvalidResponseError,
  AiProviderNotConfiguredError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  AiRateLimitedError,
  AiThreadForbiddenError,
  AiThreadNotFoundError,
} from "@/application/ai/errors";
import { validateAiImageDataUrl } from "@/application/ai/image-input";
import { resolveTimeoutMs } from "@/application/ai/models";
import type { AskAiCoachInput, AskAiCoachResult } from "@/application/ai/types";

/** W10-B — headroom on top of the provider budgets for ai-api's own DB / context / persistence round trips. */
const AI_COACH_ASK_STREAM_IDLE_MARGIN_MS = 30_000;

/**
 * W10-B — the idle bound of the forwarded coach stream (connection, and every gap between received chunks).
 *
 * It must not be shorter than ai-api's longest legitimate silence, or a slow but successful ask becomes a learner-visible
 * `error` while ai-api still finishes and persists the assistant row. ai-api's longest silence is the
 * `deep_with_critic` route, which emits no token until the end, preceded by the parallel pre-answer loads whose
 * longest member is the flag-gated retrieval embedding:
 *   embedding (pre-answer) + deepReasoning candidate + its one fastCoach fallback + critic + fastCoach synthesis
 *   + safety gate, plus a margin.
 * Every other route is silent for less (vision: embedding + vision; fast / deep stream from the first token, a
 * non-streamed fallback adds at most one more role budget). Derived from Core's model catalog, whose role timeouts
 * ai-api's catalog mirrors (pinned by `forwarding.test.ts` against ai-api's own catalog), never copied numbers.
 * The other `AiServiceClient` calls keep the generic `timeoutMs`.
 */
export const AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS: number =
  resolveTimeoutMs("embedding") +
  resolveTimeoutMs("deepReasoning") +
  resolveTimeoutMs("fastCoach") +
  resolveTimeoutMs("critic") +
  resolveTimeoutMs("fastCoach") +
  resolveTimeoutMs("safety") +
  AI_COACH_ASK_STREAM_IDLE_MARGIN_MS;

/**
 * W10-B (WAVE10_EXECUTION_BRIEF §4 "W10-B", D-W10-6) — Core's forwarding flag. Off by default: only `true` / `1`
 * (case-insensitive, trimmed) turn it on; unset, empty or any other value keeps today's Core orchestration path
 * (fail closed to the legacy path, never a request-time throw).
 */
export function isCoachOrchestrationInAiApiEnabled(): boolean {
  const raw = process.env.AI_COACH_ORCHESTRATION_IN_AI_API?.trim().toLowerCase();
  return raw === "true" || raw === "1";
}

/**
 * The outcome of one forwarded coach ask (W10-B). `done` carries ai-api's terminal event unchanged; `error` carries
 * ai-api's own `error` event message, or `null` when the failure is a transport / protocol one (unreachable, timeout,
 * non-2xx, missing credential, malformed or truncated stream). Never throws.
 */
export type AiCoachAskStreamOutcome =
  | { readonly kind: "done"; readonly event: AiCoachAskDoneEvent }
  | { readonly kind: "error"; readonly message: string | null };

export interface AiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  /** W10-B — idle bound of {@link AiServiceClient.systemCoachAskStream}; defaults to {@link AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS}. */
  coachStreamIdleTimeoutMs?: number;
  serviceSecret?: string;
}

export class AiServiceClient {
  private readonly explicitBaseUrl?: string;
  private readonly explicitServiceSecret?: string;
  private readonly timeoutMs: number;
  private readonly coachStreamIdleTimeoutMs: number;

  constructor(options?: AiClientOptions) {
    this.explicitBaseUrl = options?.baseUrl;
    this.explicitServiceSecret = options?.serviceSecret;
    this.timeoutMs = options?.timeoutMs ?? 60_000;
    this.coachStreamIdleTimeoutMs = options?.coachStreamIdleTimeoutMs ?? AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS;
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
   * W10-B (D-W10-5) — forwards one coach ask to ai-api's `POST /v1/internal/ai/coach/ask` and relays its NDJSON.
   *
   * - Service auth as `core` (`x-service-auth`), never a bearer; a missing credential fails closed before any request.
   * - The body is built field by field from {@link AiCoachAskRequest} (exactly `userId`, `threadId?`, `message`,
   *   `image?`), so no caller-supplied extra key can ride along.
   * - `onToken` receives each valid `token` event in order; the terminal `done` / `error` event is returned.
   * - Its own idle bound ({@link AI_COACH_ASK_STREAM_IDLE_TIMEOUT_MS}, not the generic `timeoutMs`) covers the
   *   connection and every gap between received chunks, re-armed per chunk; on expiry the request is aborted and the
   *   outcome is a transport `error`. It is at least ai-api's longest legitimate silence, so a slow successful ask is
   *   never cut off.
   * - Any event that fails the contract validator, a token after the terminal event, or a stream that ends without a
   *   terminal event is a protocol `error` (fail closed; a partial answer is never turned into `done`).
   */
  public async systemCoachAskStream(
    request: AiCoachAskRequest,
    onToken: (delta: string) => void,
    correlation?: RequestCorrelationInput
  ): Promise<AiCoachAskStreamOutcome> {
    const transportError: AiCoachAskStreamOutcome = { kind: "error", message: null };
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const armTimer = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), this.coachStreamIdleTimeoutMs);
    };

    try {
      const body: AiCoachAskRequest = { userId: request.userId, message: request.message };
      if (request.threadId !== undefined) body.threadId = request.threadId;
      if (request.image !== undefined) body.image = request.image;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      };
      Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      armTimer();
      const res = await fetch(`${this.baseUrl}${AI_COACH_ASK_ROUTE_PATH}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        await res.body?.cancel().catch(() => undefined);
        return transportError;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let terminal: AiCoachAskStreamOutcome | null = null;

      const handleLine = (line: string): boolean => {
        const trimmed = line.trim();
        if (!trimmed) return true;
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          return false;
        }
        if (terminal !== null || !isAiCoachAskStreamEvent(parsed)) return false;
        if (parsed.type === "token") {
          onToken(parsed.text);
        } else if (parsed.type === "done") {
          terminal = { kind: "done", event: parsed };
        } else {
          terminal = { kind: "error", message: parsed.message };
        }
        return true;
      };

      while (true) {
        armTimer();
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!handleLine(line)) {
            await reader.cancel().catch(() => undefined);
            return transportError;
          }
        }
      }
      buffer += decoder.decode();
      if (!handleLine(buffer)) return transportError;

      return terminal ?? transportError;
    } catch {
      return transportError;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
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

/**
 * W10-B — the safe error texts ai-api may relay to the learner: exactly the default messages of Core's AI domain errors
 * (the texts Core's own `toSafeError` lets through on the flag-off path). Built from the classes, never copied.
 */
const FORWARDED_COACH_SAFE_ERROR_MESSAGES: ReadonlySet<string> = new Set(
  [
    new AiNotAuthenticatedError(),
    new AiInvalidMessageError(),
    new AiThreadNotFoundError(),
    new AiThreadForbiddenError(),
    new AiRateLimitedError(),
    new AiProviderNotConfiguredError(),
    new AiProviderUnavailableError(),
    new AiProviderTimeoutError(),
    new AiProviderInvalidResponseError(),
  ].map((err) => err.message),
);

/**
 * W10-B — the flag-on coach ask (WAVE10 §4 "W10-B"): Core forwards to ai-api and does NOT run its own context,
 * AI rate-limit, usage or thread code. Shared by the streaming route and the server action so both map identically.
 *
 * - `userId` is the caller's authenticated session id (never a body value); only `threadId`, `message` and the photo
 *   are forwarded.
 * - The photo is validated with Core's own validator first, so an invalid photo fails with the exact flag-off text and
 *   is never forwarded (ai-api validates again; it stays authoritative).
 * - `done` becomes Core's {@link AskAiCoachResult} (same field order; `createdAt` parsed back to a `Date`, which
 *   serializes to the same ISO text on the browser stream).
 * - An ai-api `error` whose text is one of Core's safe AI error texts is rethrown as that text ({@link DomainError});
 *   anything else (an unknown text, a transport or protocol failure) throws a plain `Error`, which the callers'
 *   existing `toSafeError` reduces to their generic fallback. No thread, message, usage or rate-limit write happens
 *   in Core either way.
 */
export async function askAiCoachViaAiApi(
  userId: string,
  input: AskAiCoachInput,
  onToken: (delta: string) => void = () => undefined,
  client: AiServiceClient = aiServiceClient,
): Promise<AskAiCoachResult> {
  const image = input.imageDataUrl !== undefined ? validateAiImageDataUrl(input.imageDataUrl) : undefined;

  const request: AiCoachAskRequest = { userId, message: input.message };
  if (input.threadId !== undefined) request.threadId = input.threadId;
  if (image !== undefined) request.image = image;

  const outcome = await client.systemCoachAskStream(request, onToken);
  if (outcome.kind === "error") {
    if (outcome.message !== null && FORWARDED_COACH_SAFE_ERROR_MESSAGES.has(outcome.message)) {
      throw new DomainError(outcome.message);
    }
    throw new Error("ai-api coach ask failed");
  }

  const { event } = outcome;
  return {
    threadId: event.threadId,
    message: {
      id: event.message.id,
      threadId: event.message.threadId,
      userId: event.message.userId,
      role: "assistant",
      content: event.message.content,
      createdAt: new Date(event.message.createdAt),
    },
    usage: event.usage === undefined ? undefined : { totalTokens: event.usage.totalTokens },
  };
}
