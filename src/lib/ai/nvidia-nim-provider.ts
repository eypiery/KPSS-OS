import {
  DEFAULT_AI_MODEL,
  NVIDIA_NIM_DEFAULT_BASE_URL,
  AI_COACH_MAX_OUTPUT_TOKENS,
  AI_COACH_DEFAULT_TEMPERATURE,
  AI_PROVIDER_DEFAULT_TIMEOUT_MS,
} from "@/application/ai/config";
import {
  AiProviderInvalidResponseError,
  AiProviderNotConfiguredError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  AiRateLimitedError,
} from "@/application/ai/errors";
import type {
  AiProvider,
  AiProviderInput,
  AiProviderResponse,
} from "@/application/ai/types";

export type NvidiaNimProviderOptions = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
};

/**
 * AI-COACH-BACKEND-A — NVIDIA Build / NVIDIA NIM Barındırılan Çıkarım Sağlayıcısı.
 * OpenAI-uyumlu `/chat/completions` HTTP uç noktasını kullanır.
 * Güvenlik: API anahtarı istemciye asla sızdırılmaz, loglanmaz.
 */
export class NvidiaNimProvider implements AiProvider {
  readonly provider = "nvidia_nim";
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(options: NvidiaNimProviderOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
    this.baseUrl = (
      options.baseUrl ??
      process.env.NVIDIA_NIM_BASE_URL ??
      NVIDIA_NIM_DEFAULT_BASE_URL
    ).replace(/\/+$/, "");
    this.model = options.model ?? process.env.AI_MODEL ?? DEFAULT_AI_MODEL;
    this.timeoutMs = options.timeoutMs ?? AI_PROVIDER_DEFAULT_TIMEOUT_MS;
  }

  async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new AiProviderNotConfiguredError();
    }

    const endpoint = `${this.baseUrl}/chat/completions`;
    const startTime = Date.now();

    const messages = [
      { role: "system", content: input.systemPrompt },
      ...input.messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    ];

    const body = {
      model: this.model,
      messages,
      max_tokens: input.maxTokens ?? AI_COACH_MAX_OUTPUT_TOKENS,
      temperature: input.temperature ?? AI_COACH_DEFAULT_TEMPERATURE,
    };

    // Zaman aşımı kontrolü (AbortController)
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
        (err instanceof Error && err.name === "AbortError") ||
        controller.signal.aborted;

      if (isAbort) {
        throw new AiProviderTimeoutError();
      }

      throw new AiProviderUnavailableError();
    } finally {
      clearTimeout(timeoutId);
    }

    const latencyMs = Date.now() - startTime;

    // HTTP durum kodu normalizasyonu
    if (!response.ok) {
      const status = response.status;
      if (status === 401 || status === 403) {
        throw new AiProviderNotConfiguredError(
          "AI sağlayıcısı kimlik doğrulaması başarısız oldu.",
        );
      }
      if (status === 429) {
        throw new AiRateLimitedError(
          "AI servisi şu anda yoğun. Lütfen biraz sonra tekrar dene.",
        );
      }
      if (status === 408 || status === 504) {
        throw new AiProviderTimeoutError();
      }
      if (status >= 500) {
        throw new AiProviderUnavailableError();
      }
      throw new AiProviderUnavailableError();
    }

    type OpenAiCompletionResponse = {
      choices?: Array<{
        message?: {
          role?: string;
          content?: string;
        };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };

    let json: OpenAiCompletionResponse | undefined;
    try {
      json = (await response.json()) as OpenAiCompletionResponse;
    } catch {
      throw new AiProviderInvalidResponseError();
    }

    const choice = json?.choices?.[0];
    const content = choice?.message?.content;

    if (typeof content !== "string" || content.trim().length === 0) {
      throw new AiProviderInvalidResponseError();
    }

    const usage = json?.usage
      ? {
          inputTokens: typeof json.usage.prompt_tokens === "number" ? json.usage.prompt_tokens : undefined,
          outputTokens: typeof json.usage.completion_tokens === "number" ? json.usage.completion_tokens : undefined,
          totalTokens: typeof json.usage.total_tokens === "number" ? json.usage.total_tokens : undefined,
        }
      : undefined;

    return {
      content: content.trim(),
      provider: this.provider,
      model: this.model,
      usage,
      latencyMs,
    };
  }
}
