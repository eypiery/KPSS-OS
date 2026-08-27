/**
 * AI-COACH-MULTI-MODEL-A — Yetenek-odaklı (capability-oriented) sağlayıcı
 * arayüzleri. Her arayüz TEK bir yeteneği temsil eder; hiçbir sağlayıcı
 * "her metodu opsiyonel" tipte dev bir arayüz uygulamak zorunda değildir.
 * Mevcut `AiProvider` (metin üretimi) DEĞİŞTİRİLMEZ — bu dosya onu genişletir.
 */

import type { AiConversationMessage, AiProvider, AiProviderInput, AiProviderResponse, AiProviderUsage } from "./types";

/** Mevcut `AiProvider`in yetenek-odaklı adı — geriye dönük uyumluluk için takma ad. */
export type TextGenerationProvider = AiProvider;

/**
 * AI-COACH-LATENCY-A — İSTEĞE BAĞLI akış yeteneği. `AiProvider`e ZORUNLU
 * bir metot olarak eklenmez (`FakeAiProvider`/güvenlik/embedding gibi
 * akışa ihtiyacı olmayan sağlayıcılar bunu uygulamak ZORUNDA kalmaz) —
 * yalnızca DESTEKLEYEN sağlayıcılar bu arayüzü de uygular. Çağıran taraf
 * `supportsStreaming()` ile kontrol eder; desteklenmiyorsa `generateText`e
 * (mevcut, akışsız davranış) DÜŞER — bkz. `coach.ts`.
 */
export interface StreamingTextGenerationProvider {
  generateTextStream(input: AiProviderInput, onToken: (delta: string) => void): Promise<AiProviderResponse>;
}

export function supportsStreaming(
  provider: AiProvider,
): provider is AiProvider & StreamingTextGenerationProvider {
  return typeof (provider as Partial<StreamingTextGenerationProvider>).generateTextStream === "function";
}

// ---------------------------------------------------------------------------
// Embedding (nvidia/nemotron-3-embed-1b) — SOHBET UÇ NOKTASI DEĞİL.
// Resmi sözleşme: POST /v1/embeddings — { input, model, input_type, ... }
// ---------------------------------------------------------------------------

export type EmbeddingInputType = "query" | "passage";

export type EmbeddingRequest = {
  /** Tek metin veya toplu metin listesi. */
  input: string | string[];
  /**
   * ZORUNLU — nemotron-3-embed-1b `query` veya `passage` modunda çalışır.
   * Yanlış değer geri getirme (retrieval) doğruluğunu ciddi şekilde düşürür.
   */
  inputType: EmbeddingInputType;
  signal?: AbortSignal;
};

export type EmbeddingResponse = {
  embeddings: number[][];
  provider: string;
  model: string;
  dimensions: number;
  usage?: AiProviderUsage;
  latencyMs: number;
};

export interface EmbeddingProvider {
  embed(input: EmbeddingRequest): Promise<EmbeddingResponse>;
}

// ---------------------------------------------------------------------------
// Content Safety (nvidia/nemotron-3.5-content-safety) — sohbet uç noktasını
// kullanır AMA yanıtı serbest metin bir güvenlik etiketi dizesidir
// ("User Safety: safe|unsafe\nResponse Safety: ...\nSafety Categories: ...");
// genel bir sohbet modeli gibi DAVRANMAZ, bu yüzden ayrı bir sözleşmesi var.
// ---------------------------------------------------------------------------

export type SafetyVerdict = "safe" | "unsafe" | "unknown";

export type SafetyCheckRequest = {
  /** Sınıflandırılacak kullanıcı girdisi (varsa). */
  userText?: string;
  /** Sınıflandırılacak model çıktısı (varsa). En az biri dolu olmalı. */
  responseText?: string;
  /** true ise ihlal kategorileri de istenir (ek gecikme maliyeti). */
  includeCategories?: boolean;
  signal?: AbortSignal;
};

export type SafetyCheckResponse = {
  userSafety: SafetyVerdict;
  /** `responseText` gönderilmediyse `null`. */
  responseSafety: SafetyVerdict | null;
  categories: string[];
  provider: string;
  model: string;
  latencyMs: number;
};

export interface SafetyProvider {
  classify(input: SafetyCheckRequest): Promise<SafetyCheckResponse>;
}

// ---------------------------------------------------------------------------
// Multimodal / Vision (meta/muse-glimmer-30b) — OpenAI-uyumlu sohbet uç
// noktası, ancak son kullanıcı mesajına `image_url` içerik parçası eklenir.
// ---------------------------------------------------------------------------

export type MultimodalGenerateInput = {
  systemPrompt: string;
  messages: AiConversationMessage[];
  /** `data:image/jpeg;base64,...` veya `data:image/png;base64,...` biçiminde. */
  imageDataUrl: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
};

export type MultimodalGenerateResponse = {
  content: string;
  provider: string;
  model: string;
  usage?: AiProviderUsage;
  latencyMs: number;
};

export interface MultimodalProvider {
  generateFromImage(input: MultimodalGenerateInput): Promise<MultimodalGenerateResponse>;
}
