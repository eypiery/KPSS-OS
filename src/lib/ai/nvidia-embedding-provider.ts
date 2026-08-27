import {
  AI_PROVIDER_DEFAULT_TIMEOUT_MS,
  NVIDIA_NIM_DEFAULT_BASE_URL,
} from "@/application/ai/config";
import {
  AiProviderInvalidResponseError,
  AiProviderNotConfiguredError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  AiRateLimitedError,
} from "@/application/ai/errors";
import type {
  EmbeddingProvider,
  EmbeddingRequest,
  EmbeddingResponse,
} from "@/application/ai/capabilities";

export type NvidiaEmbeddingProviderOptions = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
};

/** nvidia/nemotron-3-embed-1b resmi sözleşmesi: 2048 boyutlu yoğun vektör. */
export const NEMOTRON_EMBED_1B_DIMENSIONS = 2048;

type NvidiaEmbeddingsResponse = {
  data?: Array<{ embedding?: number[]; index?: number }>;
  usage?: { prompt_tokens?: number; total_tokens?: number };
};

/**
 * AI-COACH-MULTI-MODEL-A — nvidia/nemotron-3-embed-1b sağlayıcısı.
 *
 * KRİTİK: Bu bir sohbet modeli DEĞİLDİR. Resmi NVIDIA Build sözleşmesi
 * `POST /v1/embeddings` — `/chat/completions`ten TAMAMEN AYRI bir uç nokta ve
 * gövde şeması kullanır (bkz. docs.api.nvidia.com/nim/reference/
 * nvidia-nemotron-3-embed-1b-infer). Bu yüzden paylaşılan chat istemcisini
 * KULLANMAZ — kasıtlı olarak.
 *
 * `input_type` ZORUNLUDUR: `query` (arama sorgusu) veya `passage` (indekslenen
 * içerik). Yanlış değer retrieval doğruluğunu ciddi biçimde düşürür.
 */
export class NvidiaEmbeddingProvider implements EmbeddingProvider {
  readonly provider = "nvidia_nim";
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  readonly model: string;
  private readonly timeoutMs: number;

  constructor(options: NvidiaEmbeddingProviderOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
    this.baseUrl = (
      options.baseUrl ??
      process.env.NVIDIA_NIM_BASE_URL ??
      NVIDIA_NIM_DEFAULT_BASE_URL
    ).replace(/\/+$/, "");
    this.model = options.model ?? process.env.AI_MODEL_EMBEDDING ?? "nvidia/nemotron-3-embed-1b";
    this.timeoutMs = options.timeoutMs ?? AI_PROVIDER_DEFAULT_TIMEOUT_MS;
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
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      const isAbort =
        (err instanceof Error && err.name === "AbortError") || controller.signal.aborted;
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

    const embeddings = [...rows]
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((row) => row.embedding);

    // AI-COACH-NVIDIA-COMPAT-A — katı doğrulama: her vektör tam olarak
    // resmi 2048 boyutta ve YALNIZCA sonlu sayısal değerlerden oluşmalı.
    // Sessizce "kabaca doğru görünen" bir vektörü kabul etmek yerine,
    // sözleşmeden herhangi bir sapma açıkça reddedilir.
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
      usage: json?.usage
        ? {
            inputTokens: json.usage.prompt_tokens,
            totalTokens: json.usage.total_tokens,
          }
        : undefined,
      latencyMs,
    };
  }
}
