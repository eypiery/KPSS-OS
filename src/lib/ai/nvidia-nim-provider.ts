import {
  DEFAULT_AI_MODEL,
  NVIDIA_NIM_DEFAULT_BASE_URL,
  AI_COACH_MAX_OUTPUT_TOKENS,
  AI_COACH_DEFAULT_TEMPERATURE,
  AI_PROVIDER_DEFAULT_TIMEOUT_MS,
} from "@/application/ai/config";
import type {
  AiProvider,
  AiProviderInput,
  AiProviderResponse,
} from "@/application/ai/types";
import { callNvidiaChatCompletions } from "./nvidia-chat-client";

export type NvidiaNimProviderOptions = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  /**
   * AI-COACH-MULTI-MODEL-A — role'e özgü sabit sözleşme parametreleri
   * (ör. Ultra: `{ enable_thinking: true }`). İstek başına değişmez.
   */
  chatTemplateKwargs?: Record<string, unknown>;
};

/**
 * AI-COACH-BACKEND-A — NVIDIA Build / NVIDIA NIM Barındırılan Çıkarım Sağlayıcısı.
 * OpenAI-uyumlu `/chat/completions` HTTP uç noktasını kullanır.
 * Güvenlik: API anahtarı istemciye asla sızdırılmaz, loglanmaz.
 *
 * AI-COACH-MULTI-MODEL-A: HTTP/hata-normalizasyon mantığı artık paylaşılan
 * `nvidia-chat-client.ts`te yaşar (vision/safety sağlayıcılarıyla ortak).
 */
export class NvidiaNimProvider implements AiProvider {
  readonly provider = "nvidia_nim";
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  readonly model: string;
  private readonly timeoutMs: number;
  private readonly chatTemplateKwargs: Record<string, unknown> | undefined;

  constructor(options: NvidiaNimProviderOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
    this.baseUrl = (
      options.baseUrl ??
      process.env.NVIDIA_NIM_BASE_URL ??
      NVIDIA_NIM_DEFAULT_BASE_URL
    ).replace(/\/+$/, "");
    this.model = options.model ?? process.env.AI_MODEL ?? DEFAULT_AI_MODEL;
    this.timeoutMs = options.timeoutMs ?? AI_PROVIDER_DEFAULT_TIMEOUT_MS;
    this.chatTemplateKwargs = options.chatTemplateKwargs;
  }

  async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
    const messages = [
      { role: "system" as const, content: input.systemPrompt },
      ...input.messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    const result = await callNvidiaChatCompletions(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
        chatTemplateKwargs: this.chatTemplateKwargs,
      },
      {
        messages,
        maxTokens: input.maxTokens ?? AI_COACH_MAX_OUTPUT_TOKENS,
        temperature: input.temperature ?? AI_COACH_DEFAULT_TEMPERATURE,
        signal: input.signal,
      },
    );

    return {
      content: result.content,
      provider: this.provider,
      model: this.model,
      usage: result.usage,
      latencyMs: result.latencyMs,
      reasoningContent: result.reasoningContent,
    };
  }
}
