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
  /**
   * AI-COACH-NVIDIA-COMPAT-A — resmi sözleşim (`docs.api.nvidia.com/nim/
   * reference/meta-muse-glimmer-30b-infer`): DÜZ `reasoning_effort` enum'u
   * (`none|minimal|low|medium|high|max`), VARSAYILANI `"high"`dır ve bu izleme
   * `reasoning_content`, NİHAİ yanıtla AYNI `max_tokens` bütçesini paylaşır.
   * Canlı smoke'ta varsayılan `"high"` + küçük bütçe boş içerikle sonuçlandı —
   * bu yüzden koç/görsel kullanım senaryosu için bilinçli olarak `"low"`ya
   * düşürülür (üretim `max_tokens`i de ayrıca 2048'e çıkarıldı, bkz. `models.ts`).
   */
  reasoningEffort?: "none" | "minimal" | "low" | "medium" | "high" | "max";
};

const MUSE_DEFAULT_MAX_TOKENS = 2048;
const MUSE_DEFAULT_TEMPERATURE = 0.95;
const MUSE_DEFAULT_TOP_P = 1.0;

/**
 * AI-COACH-MULTI-MODEL-A — meta/muse-glimmer-30b (çok-modlu/görsel) sağlayıcısı.
 *
 * Resmi sözleşme OpenAI-uyumlu `/chat/completions`tir (bkz. docs.api.nvidia.com
 * generic chat completion reference — "Compatible with OpenAI"), görsel ise
 * son kullanıcı mesajına standart OpenAI vision içerik parçası olarak eklenir:
 * `{ type: "image_url", image_url: { url: "data:image/...;base64,..." } }`
 * — bu biçim, aynı ailedeki nemotron-3.5-content-safety'nin resmi örnek
 * gövdesinde de birebir kullanılmıştır.
 *
 * AI-COACH-NVIDIA-COMPAT-A: `temperature`/`top_p`/`max_tokens`/`reasoning_effort`
 * için resmi sözleşmede belgelenen değerler varsayılan alınır (bkz. yukarıdaki
 * alan yorumları). Yanıt her zaman `content` alanından okunur —
 * `reasoning_content` KULLANICIYA ASLA gösterilmez (`MultimodalGenerateResponse`
 * tipinde zaten yer almaz); boş/eksik `content`, paylaşılan istemci tarafından
 * zaten `AiProviderInvalidResponseError`e normalize edilir.
 */
export class NvidiaVisionProvider implements MultimodalProvider {
  readonly provider = "nvidia_nim";
  readonly model: string;
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string | undefined;
  private readonly timeoutMs: number | undefined;
  private readonly reasoningEffort: string;

  constructor(options: NvidiaVisionProviderOptions = {}) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl;
    this.model = options.model ?? process.env.AI_MODEL_VISION ?? "meta/muse-glimmer-30b";
    this.timeoutMs = options.timeoutMs;
    this.reasoningEffort = options.reasoningEffort ?? "low";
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
        topLevelExtra: { reasoning_effort: this.reasoningEffort },
      },
      {
        messages,
        maxTokens: input.maxTokens ?? MUSE_DEFAULT_MAX_TOKENS,
        temperature: input.temperature ?? MUSE_DEFAULT_TEMPERATURE,
        topP: MUSE_DEFAULT_TOP_P,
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
