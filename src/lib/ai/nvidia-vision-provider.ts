import type {
  MultimodalGenerateInput,
  MultimodalGenerateResponse,
  MultimodalProvider,
} from "@/application/ai/capabilities";
import { callNvidiaChatCompletions, type NvidiaChatMessage } from "./nvidia-chat-client";

export type NvidiaVisionProviderOptions = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
};

/**
 * AI-COACH-MULTI-MODEL-A — meta/muse-glimmer-30b (çok-modlu/görsel) sağlayıcısı.
 *
 * Resmi sözleşme OpenAI-uyumlu `/chat/completions`tir (bkz. docs.api.nvidia.com
 * generic chat completion reference — "Compatible with OpenAI"), görsel ise
 * son kullanıcı mesajına standart OpenAI vision içerik parçası olarak eklenir:
 * `{ type: "image_url", image_url: { url: "data:image/...;base64,..." } }`
 * — bu biçim, aynı ailedeki nemotron-3.5-content-safety'nin resmi örnek
 * gövdesinde de birebir kullanılmıştır.
 */
export class NvidiaVisionProvider implements MultimodalProvider {
  readonly provider = "nvidia_nim";
  readonly model: string;
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string | undefined;
  private readonly timeoutMs: number | undefined;

  constructor(options: NvidiaVisionProviderOptions = {}) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl;
    this.model = options.model ?? process.env.AI_MODEL_VISION ?? "meta/muse-glimmer-30b";
    this.timeoutMs = options.timeoutMs;
  }

  async generateFromImage(input: MultimodalGenerateInput): Promise<MultimodalGenerateResponse> {
    const priorMessages: NvidiaChatMessage[] = input.messages.slice(0, -1).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    const lastUserMessage = input.messages[input.messages.length - 1];

    const messages: NvidiaChatMessage[] = [
      { role: "system", content: input.systemPrompt },
      ...priorMessages,
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: input.imageDataUrl } },
          { type: "text", text: lastUserMessage?.content ?? "" },
        ],
      },
    ];

    const result = await callNvidiaChatCompletions(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
      },
      {
        messages,
        maxTokens: input.maxTokens,
        temperature: input.temperature,
        signal: input.signal,
      },
    );

    return {
      content: result.content,
      provider: this.provider,
      model: this.model,
      usage: result.usage,
      latencyMs: result.latencyMs,
    };
  }
}
