/**
 * @fileoverview W10-A1 — nvidia/nemotron-3-embed-1b embedding provider, ported from Core
 * `src/lib/ai/nvidia-embedding-provider.ts` (which has no runtime caller, C5).
 *
 * Not a chat model: the official contract is `POST /v1/embeddings` with a mandatory `input_type` (`query` | `passage`).
 * The vector retrieval port that would use it is DISABLED (`AI_RETRIEVAL_VECTOR_ENABLED` is refused at startup; engine,
 * embedding model and reranker are TBD, D-W10-9) — this class ships unwired. Every option is explicit (no environment
 * read); it is a model-provider transport, not an owner call, so it does not go through `sources/owner-http.ts`.
 */

import type { EmbeddingProvider, EmbeddingRequest, EmbeddingResponse } from "../orchestration/capabilities.js";
import {
  AiProviderInvalidResponseError,
  AiProviderNotConfiguredError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  AiRateLimitedError,
} from "../orchestration/errors.js";

export interface NvidiaEmbeddingProviderOptions {
  apiKey?: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

/** nvidia/nemotron-3-embed-1b official contract: 2048-dimensional dense vectors. */
export const NEMOTRON_EMBED_1B_DIMENSIONS = 2048;

type NvidiaEmbeddingsResponse = {
  data?: Array<{ embedding?: number[]; index?: number }>;
  usage?: { prompt_tokens?: number; total_tokens?: number };
};

export class NvidiaEmbeddingProvider implements EmbeddingProvider {
  readonly provider = "nvidia_nim";
  readonly model: string;
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: NvidiaEmbeddingProviderOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.model = options.model;
    this.timeoutMs = options.timeoutMs;
  }

  async embed(input: EmbeddingRequest): Promise<EmbeddingResponse> {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new AiProviderNotConfiguredError();
    }

    const endpoint = `${this.baseUrl}/embeddings`;
    const startTime = Date.now();
    const body = {
      input: input.input,
      model: this.model,
      input_type: input.inputType,
      encoding_format: "float" as const,
      truncate: "END" as const,
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    if (input.signal) {
      input.signal.addEventListener("abort", () => controller.abort());
    }

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err: unknown) {
      const isAbort = (err instanceof Error && err.name === "AbortError") || controller.signal.aborted;
      if (isAbort) throw new AiProviderTimeoutError();
      throw new AiProviderUnavailableError();
    } finally {
      clearTimeout(timeoutId);
    }

    const latencyMs = Date.now() - startTime;

    if (!response.ok) {
      const status = response.status;
      if (status === 401 || status === 403) {
        throw new AiProviderNotConfiguredError("AI sağlayıcısı kimlik doğrulaması başarısız oldu.");
      }
      if (status === 429) {
        throw new AiRateLimitedError("AI servisi şu anda yoğun. Lütfen biraz sonra tekrar dene.");
      }
      if (status === 408 || status === 504) {
        throw new AiProviderTimeoutError();
      }
      throw new AiProviderUnavailableError(undefined, status);
    }

    let json: NvidiaEmbeddingsResponse | undefined;
    try {
      json = (await response.json()) as NvidiaEmbeddingsResponse;
    } catch {
      throw new AiProviderInvalidResponseError();
    }

    const rows = json?.data;
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new AiProviderInvalidResponseError();
    }

    const embeddings = [...rows].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((row) => row.embedding);

    // Strict: every vector has exactly the official dimension and only finite numbers.
    const isValidVector = (vec: unknown): vec is number[] =>
      Array.isArray(vec) &&
      vec.length === NEMOTRON_EMBED_1B_DIMENSIONS &&
      vec.every((v) => typeof v === "number" && Number.isFinite(v));

    if (!embeddings.every(isValidVector)) {
      throw new AiProviderInvalidResponseError();
    }

    return {
      embeddings: embeddings as number[][],
      provider: this.provider,
      model: this.model,
      dimensions: (embeddings[0] as number[]).length,
      usage: json?.usage ? { inputTokens: json.usage.prompt_tokens, totalTokens: json.usage.total_tokens } : undefined,
      latencyMs,
    };
  }
}
