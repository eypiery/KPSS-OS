/**
 * @fileoverview API Edge / Gateway Client adapter for AI API service.
 * Resilient proxy seam with bounded timeouts, request correlation, streaming, and failure isolation.
 */

import {
  type AiChatRequest,
  type AiChatResponse,
  type AiHealthResponse,
  type AiMetaDto,
  HEADER_REQUEST_ID,
} from "@kpss/contracts";

export interface AiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export class AiServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options?: AiClientOptions) {
    this.baseUrl = options?.baseUrl ?? process.env.AI_API_BASE_URL ?? "http://localhost:3002";
    this.timeoutMs = options?.timeoutMs ?? 60_000;
  }

  /**
   * Fetches AI API metadata with failure isolation.
   */
  public async getMeta(requestId?: string): Promise<AiMetaDto | null> {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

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
  public async checkLive(requestId?: string): Promise<AiHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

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
  public async checkReady(requestId?: string): Promise<AiHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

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
    requestId?: string
  ): Promise<AiChatResponse | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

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
    requestId?: string
  ): Promise<AiChatResponse | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
        Authorization: `Bearer ${token.trim()}`,
      };
      if (requestId) headers[HEADER_REQUEST_ID] = requestId;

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
