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
import type { AiProviderUsage } from "@/application/ai/types";

/**
 * AI-COACH-MULTI-MODEL-A — `nvidia-nim-provider.ts`ten çıkarılan paylaşılan
 * `/v1/chat/completions` istemcisi. Metin (Lightning/Ultra/DeepSeek), görsel
 * (Muse Glimmer) ve içerik güvenliği (Content Safety) sağlayıcılarının
 * TAMAMI aynı HTTP/zaman-aşımı/hata-normalizasyon mantığını paylaşır —
 * mantık üç yerde kopyalanmaz.
 *
 * `/v1/embeddings` bu istemciyi KULLANMAZ (farklı sözleşme, bkz.
 * `nvidia-embedding-provider.ts`).
 */

export type NvidiaChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type NvidiaChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | NvidiaChatContentPart[];
};

export type NvidiaChatClientOptions = {
  apiKey?: string;
  baseUrl?: string;
  model: string;
  timeoutMs?: number;
  /**
   * Model'e özgü sabit sözleşme parametreleri, yalnızca gövdenin `chat_template_kwargs`
   * alanı altına yerleştirilir (ör. Content Safety için
   * `{ request_categories: "/categories", enable_thinking: false }`,
   * Lightning için `{ enable_thinking: false }`). Rol bazında SABİTTİR,
   * istek başına DEĞİŞMEZ — istemciden asla gelmez.
   */
  chatTemplateKwargs?: Record<string, unknown>;
  /**
   * AI-COACH-NVIDIA-COMPAT-A — resmi NVIDIA Build API referansına göre
   * DÜZ (gövdenin KÖKÜNDE, `chat_template_kwargs` içinde DEĞİL) gönderilmesi
   * gereken alanlar — ör. Ultra/DeepSeek/Muse'ün `reasoning_effort` enum'u,
   * Lightning'in `reasoning_budget`'ı. `docs.api.nvidia.com`daki her modelin
   * kendi `-infer` referans sayfası doğrulanarak eklenmiştir. Rol bazında
   * SABİTTİR, istemciden asla gelmez.
   */
  topLevelExtra?: Record<string, unknown>;
};

export type NvidiaChatCompletionRequest = {
  messages: NvidiaChatMessage[];
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  signal?: AbortSignal;
};

export type NvidiaChatCompletionResult = {
  content: string;
  reasoningContent?: string;
  usage?: AiProviderUsage;
  latencyMs: number;
};

type OpenAiCompletionResponse = {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string;
      reasoning_content?: string;
      reasoning?: string;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
};

export async function callNvidiaChatCompletions(
  options: NvidiaChatClientOptions,
  request: NvidiaChatCompletionRequest,
): Promise<NvidiaChatCompletionResult> {
  const apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new AiProviderNotConfiguredError();
  }

  const baseUrl = (
    options.baseUrl ??
    process.env.NVIDIA_NIM_BASE_URL ??
    NVIDIA_NIM_DEFAULT_BASE_URL
  ).replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs ?? AI_PROVIDER_DEFAULT_TIMEOUT_MS;

  const endpoint = `${baseUrl}/chat/completions`;
  const startTime = Date.now();

  const body: Record<string, unknown> = {
    model: options.model,
    messages: request.messages,
    max_tokens: request.maxTokens,
    temperature: request.temperature,
    stream: false,
  };
  if (request.topP !== undefined) body.top_p = request.topP;
  if (options.chatTemplateKwargs) body.chat_template_kwargs = options.chatTemplateKwargs;
  if (options.topLevelExtra) Object.assign(body, options.topLevelExtra);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  if (request.signal) {
    request.signal.addEventListener("abort", () => controller.abort());
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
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
    // AI-COACH-NVIDIA-COMPAT-A — durum kodu dahili tanı için saklanır (bkz.
    // `AiProviderUnavailableError.httpStatus`); ASLA kullanıcıya/istemciye
    // gösterilmez (`toSafeError` yalnızca `.message`i çıkarır).
    throw new AiProviderUnavailableError(undefined, status);
  }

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
    reasoningContent: choice?.message?.reasoning_content ?? choice?.message?.reasoning ?? undefined,
    usage,
    latencyMs,
  };
}
