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

function resolveApiKey(options: NvidiaChatClientOptions): string {
  const apiKey = options.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new AiProviderNotConfiguredError();
  }
  return apiKey;
}

function resolveEndpoint(options: NvidiaChatClientOptions): string {
  const baseUrl = (
    options.baseUrl ??
    process.env.NVIDIA_NIM_BASE_URL ??
    NVIDIA_NIM_DEFAULT_BASE_URL
  ).replace(/\/+$/, "");
  return `${baseUrl}/chat/completions`;
}

function buildRequestBody(
  options: NvidiaChatClientOptions,
  request: NvidiaChatCompletionRequest,
  stream: boolean,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: options.model,
    messages: request.messages,
    max_tokens: request.maxTokens,
    temperature: request.temperature,
    stream,
  };
  if (stream) {
    // Yaygın OpenAI-uyumlu (vLLM tabanlı) uzantı — akış bittiğinde son SSE
    // parçasında `usage` alanını da iste. Sağlayıcı desteklemiyorsa alan
    // sessizce yok sayılır (`usage` o zaman `undefined` kalır) — kritik bir
    // bağımlılık DEĞİLDİR, yalnızca tanılama/muhasebe için "varsa iyi".
    body.stream_options = { include_usage: true };
  }
  if (request.topP !== undefined) body.top_p = request.topP;
  if (options.chatTemplateKwargs) body.chat_template_kwargs = options.chatTemplateKwargs;
  if (options.topLevelExtra) Object.assign(body, options.topLevelExtra);
  return body;
}

function throwForNonOkStatus(status: number): never {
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

export async function callNvidiaChatCompletions(
  options: NvidiaChatClientOptions,
  request: NvidiaChatCompletionRequest,
): Promise<NvidiaChatCompletionResult> {
  const apiKey = resolveApiKey(options);
  const endpoint = resolveEndpoint(options);
  const timeoutMs = options.timeoutMs ?? AI_PROVIDER_DEFAULT_TIMEOUT_MS;
  const startTime = Date.now();

  const body = buildRequestBody(options, request, false);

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

  if (!response.ok) throwForNonOkStatus(response.status);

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

type OpenAiStreamChunk = {
  choices?: Array<{
    delta?: {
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

/**
 * AI-COACH-LATENCY-A — SSE (`stream:true`) ile artımlı yanıt üretimi.
 * YALNIZCA `delta.content` parçaları `onDelta`ya iletilir —
 * `delta.reasoning_content`/`delta.reasoning` ASLA `onDelta`ya verilmez
 * (kullanıcıya akış olarak sızmaması için kaynak noktasında engellenir;
 * yalnızca dönüş değerinin `reasoningContent` alanında, tanılama amaçlı
 * biriktirilir). Bağlantı/HTTP-durumu hataları `onDelta` HİÇ çağrılmadan
 * ÖNCE oluşursa normal şekilde fırlatılır (çağıran taraf güvenle
 * fallback deneyebilir). İlk parça teslim edildikten SONRA oluşan bir hata
 * da fırlatılır — ama artık kullanıcıya BİR ŞEYLER gösterilmiş olabileceği
 * için çağıran taraf bu noktadan sonra fallback DENEMEMELİDİR (bkz. `coach.ts`
 * `generateWithFallback`'in akış-farkında sürümü).
 */
export async function streamNvidiaChatCompletion(
  options: NvidiaChatClientOptions,
  request: NvidiaChatCompletionRequest,
  onDelta: (contentDelta: string) => void,
): Promise<NvidiaChatCompletionResult> {
  const apiKey = resolveApiKey(options);
  const endpoint = resolveEndpoint(options);
  const timeoutMs = options.timeoutMs ?? AI_PROVIDER_DEFAULT_TIMEOUT_MS;
  const startTime = Date.now();

  const body = buildRequestBody(options, request, true);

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
        Accept: "text/event-stream",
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
  }

  if (!response.ok) {
    clearTimeout(timeoutId);
    throwForNonOkStatus(response.status);
  }

  if (!response.body) {
    clearTimeout(timeoutId);
    throw new AiProviderInvalidResponseError();
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let reasoningContent = "";
  let usage: NvidiaChatCompletionResult["usage"];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() ?? "";

      for (const event of events) {
        for (const line of event.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice("data:".length).trim();
          if (payload === "[DONE]") continue;

          let chunk: OpenAiStreamChunk;
          try {
            chunk = JSON.parse(payload) as OpenAiStreamChunk;
          } catch {
            continue; // Tek bir bozuk SSE parçası tüm akışı düşürmez.
          }

          const delta = chunk.choices?.[0]?.delta;
          if (delta?.content) {
            content += delta.content;
            onDelta(delta.content);
          }
          const reasoningDelta = delta?.reasoning_content ?? delta?.reasoning;
          if (reasoningDelta) reasoningContent += reasoningDelta;

          if (chunk.usage) {
            usage = {
              inputTokens: typeof chunk.usage.prompt_tokens === "number" ? chunk.usage.prompt_tokens : undefined,
              outputTokens:
                typeof chunk.usage.completion_tokens === "number" ? chunk.usage.completion_tokens : undefined,
              totalTokens: typeof chunk.usage.total_tokens === "number" ? chunk.usage.total_tokens : undefined,
            };
          }
        }
      }
    }
  } catch (err) {
    const isAbort = (err instanceof Error && err.name === "AbortError") || controller.signal.aborted;
    if (isAbort) throw new AiProviderTimeoutError();
    throw new AiProviderUnavailableError();
  } finally {
    clearTimeout(timeoutId);
    reader.releaseLock();
  }

  const latencyMs = Date.now() - startTime;

  if (content.trim().length === 0) {
    throw new AiProviderInvalidResponseError();
  }

  return {
    content: content.trim(),
    reasoningContent: reasoningContent || undefined,
    usage,
    latencyMs,
  };
}
