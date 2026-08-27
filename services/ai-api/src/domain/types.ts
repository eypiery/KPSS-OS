/**
 * @fileoverview Internal domain types for standalone AI service.
 */

import type { AiConversationMessageDto, AiUsageDto } from "@kpss/contracts";

export type AiModelRole =
  | "fastCoach"
  | "deepReasoning"
  | "critic"
  | "vision"
  | "embedding"
  | "safety";

export type AiModelCapability =
  | "text-generation"
  | "vision"
  | "embedding"
  | "safety";

export interface AiProviderInput {
  systemPrompt: string;
  messages: AiConversationMessageDto[];
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface AiProviderResponse {
  content: string;
  provider: string;
  model: string;
  latencyMs: number;
  usage?: AiUsageDto;
}

export interface AiProvider {
  readonly provider: string;
  readonly model: string;
  generateText(input: AiProviderInput): Promise<AiProviderResponse>;
  generateTextStream?(
    input: AiProviderInput,
    onToken: (delta: string) => void
  ): Promise<AiProviderResponse>;
}

export interface MultimodalProviderInput extends AiProviderInput {
  imageDataUrl: string;
}

export interface MultimodalProvider {
  readonly provider: string;
  readonly model: string;
  readonly capability: "vision";
  generateFromImage(input: MultimodalProviderInput): Promise<AiProviderResponse>;
  generateFromImageStream?(
    input: MultimodalProviderInput,
    onToken: (delta: string) => void
  ): Promise<AiProviderResponse>;
}

export interface SafetyCheckResult {
  safe: boolean;
  categories: Record<string, boolean>;
  rawResponse?: string;
}

export interface SafetyProvider {
  readonly provider: string;
  readonly model: string;
  readonly capability: "safety";
  checkSafety(text: string): Promise<SafetyCheckResult>;
}

export interface ModelInvocationRecord {
  role: AiModelRole;
  provider: string;
  model: string;
  status: "success" | "fallback" | "timeout" | "safety_rejected" | "provider_error";
  latencyMs: number;
  usage?: AiUsageDto;
  errorMessage?: string;
}
