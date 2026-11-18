/**
 * @fileoverview W10-A1 — capability-oriented provider interfaces, ported from Core
 * `src/application/ai/capabilities.ts`.
 *
 * Note the safety interface: the COACH path uses Core's `classify` contract (user/response verdicts) and Core's
 * fail-open `applySafetyGate` (D-W10-14). ai-api's existing `checkSafety` contract (`domain/types.ts`) stays untouched
 * and keeps serving `/v1/chat` fail-closed.
 */

import type { AiConversationMessage, AiProvider, AiProviderInput, AiProviderResponse, AiProviderUsage } from "./types.js";

export type TextGenerationProvider = AiProvider;

/** Optional streaming capability; callers check `supportsStreaming()` and fall back to `generateText`. */
export interface StreamingTextGenerationProvider {
  generateTextStream(input: AiProviderInput, onToken: (delta: string) => void): Promise<AiProviderResponse>;
}

export function supportsStreaming(provider: AiProvider): provider is AiProvider & StreamingTextGenerationProvider {
  return typeof (provider as Partial<StreamingTextGenerationProvider>).generateTextStream === "function";
}

// ---------------------------------------------------------------------------
// Embedding (nvidia/nemotron-3-embed-1b) — POST /v1/embeddings, not the chat endpoint.
// ---------------------------------------------------------------------------

export type EmbeddingInputType = "query" | "passage";

export type EmbeddingRequest = {
  input: string | string[];
  /** Required: nemotron-3-embed-1b runs in `query` or `passage` mode. */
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
// Content Safety (nvidia/nemotron-3.5-content-safety) — chat endpoint, free-text verdict labels.
// ---------------------------------------------------------------------------

export type SafetyVerdict = "safe" | "unsafe" | "unknown";

export type SafetyCheckRequest = {
  userText?: string;
  responseText?: string;
  includeCategories?: boolean;
  signal?: AbortSignal;
};

export type SafetyCheckResponse = {
  userSafety: SafetyVerdict;
  /** `null` when no `responseText` was sent. */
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
// Multimodal / Vision (meta/muse-glimmer-30b).
// ---------------------------------------------------------------------------

export type MultimodalGenerateInput = {
  systemPrompt: string;
  messages: AiConversationMessage[];
  /** `data:image/jpeg;base64,...` or `data:image/png;base64,...`. */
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
