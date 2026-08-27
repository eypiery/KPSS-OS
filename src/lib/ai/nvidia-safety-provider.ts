import type { SafetyCheckRequest, SafetyCheckResponse, SafetyProvider, SafetyVerdict } from "@/application/ai/capabilities";
import { AiInvalidMessageError } from "@/application/ai/errors";
import { callNvidiaChatCompletions } from "./nvidia-chat-client";

export type NvidiaSafetyProviderOptions = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
};

/**
 * AI-COACH-MULTI-MODEL-A — nvidia/nemotron-3.5-content-safety sağlayıcısı.
 *
 * KRİTİK: Genel bir sohbet modeli gibi DAVRANMAZ. `/chat/completions`
 * uç noktasını kullanır (aynı HTTP taşıması `nvidia-chat-client` ile
 * paylaşılır) AMA yanıt yapılandırılmış JSON DEĞİL, serbest metin bir
 * güvenlik etiketi dizesidir:
 *
 *   "User Safety: safe|unsafe
 *    Response Safety: safe|unsafe
 *    Safety Categories: <virgülle ayrılmış>"
 *
 * Bu sınıf o metni ayrıştırıp yapılandırılmış `SafetyCheckResponse`e çevirir.
 * `chat_template_kwargs.request_categories` yalnızca kategori isteniyorsa
 * `/categories` olarak gönderilir (gereksiz gecikme eklenmez).
 */
export class NvidiaSafetyProvider implements SafetyProvider {
  readonly provider = "nvidia_nim";
  readonly model: string;
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string | undefined;
  private readonly timeoutMs: number | undefined;

  constructor(options: NvidiaSafetyProviderOptions = {}) {
    this.apiKey = options.apiKey;
    this.baseUrl = options.baseUrl;
    this.model = options.model ?? process.env.AI_MODEL_SAFETY ?? "nvidia/nemotron-3.5-content-safety";
    this.timeoutMs = options.timeoutMs;
  }

  async classify(input: SafetyCheckRequest): Promise<SafetyCheckResponse> {
    const userText = input.userText?.trim();
    const responseText = input.responseText?.trim();
    if (!userText && !responseText) {
      throw new AiInvalidMessageError("Güvenlik denetimi için içerik sağlanmadı.");
    }

    const messages = [
      { role: "user" as const, content: userText || "(boş)" },
      ...(responseText ? [{ role: "assistant" as const, content: responseText }] : []),
    ];

    const result = await callNvidiaChatCompletions(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        timeoutMs: this.timeoutMs,
        chatTemplateKwargs: {
          request_categories: input.includeCategories ? "/categories" : "/no_categories",
          enable_thinking: false,
        },
      },
      {
        messages,
        maxTokens: 128,
        temperature: 0.01,
      },
    );

    const parsed = parseSafetyVerdict(result.content, Boolean(responseText));

    return {
      ...parsed,
      provider: this.provider,
      model: this.model,
      latencyMs: result.latencyMs,
    };
  }
}

function extractVerdict(text: string, label: string): SafetyVerdict {
  const match = new RegExp(`${label}\\s*:\\s*(safe|unsafe)`, "i").exec(text);
  if (!match) return "unknown";
  return match[1].toLowerCase() === "unsafe" ? "unsafe" : "safe";
}

function parseSafetyVerdict(
  text: string,
  expectResponseVerdict: boolean,
): Pick<SafetyCheckResponse, "userSafety" | "responseSafety" | "categories"> {
  const userSafety = extractVerdict(text, "User Safety");
  const responseSafety = expectResponseVerdict ? extractVerdict(text, "Response Safety") : null;

  const categoriesMatch = /Safety Categories\s*:\s*(.+)/i.exec(text);
  const categories = categoriesMatch
    ? categoriesMatch[1]
        .split(",")
        .map((c) => c.trim())
        .filter((c) => c.length > 0 && c.toLowerCase() !== "none")
    : [];

  return { userSafety, responseSafety, categories };
}
