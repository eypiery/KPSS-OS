/**
 * @fileoverview HTTP client adapter for NVIDIA NIM OpenAI-compatible chat endpoints.
 * Handles timeouts, error parsing, and SSE token streaming.
 */

import { ServiceError } from "@kpss/contracts";

export interface NvidiaClientOptions {
  apiKey?: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  chatTemplateKwargs?: Record<string, unknown>;
  topLevelExtra?: Record<string, unknown>;
  /**
   * W10-A1 — coach path only: on a streamed call, ask for the final usage chunk (`stream_options.include_usage`, Core
   * `src/lib/ai/nvidia-chat-client.ts`) and return it. Unset keeps the original stream body and result (`/v1/chat`).
   */
  includeStreamUsage?: boolean;
}

export interface NvidiaChatPayload {
  messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }>;
  maxTokens?: number;
  temperature?: number;
  /** W10-A1 — optional `top_p` (Core's vision provider sends 1.0); unset sends no `top_p` (original body). */
  topP?: number;
  signal?: AbortSignal;
}

export interface NvidiaChatResult {
  content: string;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
  latencyMs: number;
}

export async function callNvidiaChatCompletions(
  options: NvidiaClientOptions,
  payload: NvidiaChatPayload
): Promise<NvidiaChatResult> {
  const apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new ServiceError({
      code: "SERVICE_UNAVAILABLE",
      message: "NVIDIA NIM API key is not configured.",
      statusCode: 503,
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);
  const start = performance.now();

  try {
    const url = `${options.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const body: Record<string, unknown> = {
      model: options.model,
      messages: payload.messages,
      max_tokens: payload.maxTokens ?? 1024,
      temperature: payload.temperature ?? 0.7,
      stream: false,
      ...(payload.topP !== undefined ? { top_p: payload.topP } : {}),
      ...(options.chatTemplateKwargs ? { chat_template_kwargs: options.chatTemplateKwargs } : {}),
      ...(options.topLevelExtra ?? {}),
    };

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify(body),
      signal: payload.signal ?? controller.signal,
    });

    const latencyMs = Math.round(performance.now() - start);

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      if (res.status === 429) {
        throw new ServiceError({
          code: "RATE_LIMITED",
          message: "NVIDIA NIM rate limit exceeded.",
          statusCode: 429,
        });
      }
      throw new ServiceError({
        code: "SERVICE_UNAVAILABLE",
        message: `NVIDIA NIM returned HTTP ${res.status}: ${errText.slice(0, 200)}`,
        statusCode: 503,
      });
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? "";
    const usage = data.usage
      ? {
          promptTokens: data.usage.prompt_tokens ?? 0,
          completionTokens: data.usage.completion_tokens ?? 0,
          totalTokens: data.usage.total_tokens ?? 0,
        }
      : undefined;

    return { content, usage, latencyMs };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ServiceError({
        code: "GATEWAY_TIMEOUT",
        message: `NVIDIA NIM request timed out after ${options.timeoutMs}ms`,
        statusCode: 504,
      });
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function streamNvidiaChatCompletion(
  options: NvidiaClientOptions,
  payload: NvidiaChatPayload,
  onToken: (delta: string) => void
): Promise<NvidiaChatResult> {
  const apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new ServiceError({
      code: "SERVICE_UNAVAILABLE",
      message: "NVIDIA NIM API key is not configured.",
      statusCode: 503,
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);
  const start = performance.now();

  try {
    const url = `${options.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const body: Record<string, unknown> = {
      model: options.model,
      messages: payload.messages,
      max_tokens: payload.maxTokens ?? 1024,
      temperature: payload.temperature ?? 0.7,
      stream: true,
      ...(options.includeStreamUsage ? { stream_options: { include_usage: true } } : {}),
      ...(payload.topP !== undefined ? { top_p: payload.topP } : {}),
      ...(options.chatTemplateKwargs ? { chat_template_kwargs: options.chatTemplateKwargs } : {}),
      ...(options.topLevelExtra ?? {}),
    };

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify(body),
      signal: payload.signal ?? controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new ServiceError({
        code: "SERVICE_UNAVAILABLE",
        message: `NVIDIA NIM stream returned HTTP ${res.status}: ${errText.slice(0, 200)}`,
        statusCode: 503,
      });
    }

    if (!res.body) {
      throw new ServiceError({
        code: "INTERNAL_ERROR",
        message: "NVIDIA NIM stream response body is null.",
        statusCode: 500,
      });
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let accumulatedContent = "";
    let buffer = "";
    let usage: NvidiaChatResult["usage"];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":") || !trimmed.startsWith("data:")) continue;

        const dataPart = trimmed.slice(5).trim();
        if (dataPart === "[DONE]") break;

        try {
          const parsed = JSON.parse(dataPart);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta && typeof delta === "string") {
            accumulatedContent += delta;
            onToken(delta);
          }
          if (options.includeStreamUsage && parsed.usage) {
            usage = {
              promptTokens: parsed.usage.prompt_tokens ?? 0,
              completionTokens: parsed.usage.completion_tokens ?? 0,
              totalTokens: parsed.usage.total_tokens ?? 0,
            };
          }
        } catch {
          // Ignore partial frame parse error
        }
      }
    }

    const latencyMs = Math.round(performance.now() - start);
    return options.includeStreamUsage ? { content: accumulatedContent, usage, latencyMs } : { content: accumulatedContent, latencyMs };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ServiceError({
        code: "GATEWAY_TIMEOUT",
        message: `NVIDIA NIM stream timed out after ${options.timeoutMs}ms`,
        statusCode: 504,
      });
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}
