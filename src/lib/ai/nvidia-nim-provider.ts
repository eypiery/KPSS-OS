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
import { callNvidiaChatCompletions, streamNvidiaChatCompletion } from "./nvidia-chat-client";

export type NvidiaNimProviderOptions = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  /**
   * AI-COACH-MULTI-MODEL-A — role'e özgü sabit `chat_template_kwargs`
   * parametreleri (ör. Content Safety: `{ request_categories: "/categories" }`).
   * İstek başına değişmez.
   */
  chatTemplateKwargs?: Record<string, unknown>;
  /**
   * AI-COACH-NVIDIA-COMPAT-A — resmi sözleşmede DÜZ (gövde kökünde) olması
   * gereken alanlar (ör. Ultra/DeepSeek `reasoning_effort` enum'u). Rol
   * bazında SABİTTİR, istemciden asla gelmez.
   */
  topLevelExtra?: Record<string, unknown>;
  /**
   * AI-COACH-LATENCY-A — bu sağlayıcı örneğinin rol-bazlı varsayılan çıktı
   * bütçesi (bkz. `models.ts` kataloğu). Çağıran taraf `input.maxTokens` ile
   * İSTEK BAŞINA override edebilir (ör. eleştiri hattının sentez adımı);
   * vermezse bu değere, o da yoksa paylaşılan `AI_COACH_MAX_OUTPUT_TOKENS`a düşer.
   */
  defaultMaxTokens?: number;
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
  private readonly topLevelExtra: Record<string, unknown> | undefined;
  private readonly defaultMaxTokens: number | undefined;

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
    this.topLevelExtra = options.topLevelExtra;
    this.defaultMaxTokens = options.defaultMaxTokens;
  }

  private buildMessages(input: AiProviderInput) {
    return [
      { role: "system" as const, content: input.systemPrompt },
      ...input.messages.map((m) => ({ role: m.role, content: m.content })),
    ];
  }

  async generateText(input: AiProviderInput): Promise<AiProviderResponse> {
    const result = await callNvidiaChatCompletions(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
        chatTemplateKwargs: this.chatTemplateKwargs,
        topLevelExtra: this.topLevelExtra,
      },
      {
        messages: this.buildMessages(input),
        maxTokens: input.maxTokens ?? this.defaultMaxTokens ?? AI_COACH_MAX_OUTPUT_TOKENS,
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

  /**
   * AI-COACH-LATENCY-A — SSE ile artımlı üretim. `onToken`, YALNIZCA final
   * öğrenci-yüzü `content` parçalarıyla çağrılır — `reasoning_content` asla
   * bu callback'e ulaşmaz (bkz. `nvidia-chat-client.ts` kaynak noktası
   * filtresi). Dönüş değeri `generateText` ile AYNI `AiProviderResponse`
   * şeklidir; akış bittiğinde biriktirilmiş tam metni taşır.
   */
  async generateTextStream(
    input: AiProviderInput,
    onToken: (delta: string) => void,
  ): Promise<AiProviderResponse> {
    const result = await streamNvidiaChatCompletion(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
        chatTemplateKwargs: this.chatTemplateKwargs,
        topLevelExtra: this.topLevelExtra,
      },
      {
        messages: this.buildMessages(input),
        maxTokens: input.maxTokens ?? this.defaultMaxTokens ?? AI_COACH_MAX_OUTPUT_TOKENS,
        temperature: input.temperature ?? AI_COACH_DEFAULT_TEMPERATURE,
        signal: input.signal,
      },
      onToken,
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
