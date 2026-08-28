/**
 * @fileoverview Internal domain types for standalone AI service.
 */

import type {
  AiCoachMessageDto,
  AiCoachThreadDto,
  AiCoachUsageRecordDto,
  AiCoachUsageStatus,
  AiConversationMessageDto,
  AiRateLimitStatusDto,
  AiThreadMessagesResponse,
  AiUsageDto,
  AiUsageSummaryDto,
} from "@kpss/contracts";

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

// ============================================================================
// AI PERSISTENCE REPOSITORY CONTRACT
// ============================================================================

export interface RecordUsageParams {
  userId: string;
  threadId?: string | null;
  provider: string;
  model: string;
  latencyMs: number;
  status: AiCoachUsageStatus;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  errorMessage?: string | null;
  requestedAt?: Date;
}

export interface IAiPersistenceRepository {
  // Threads
  createThread(userId: string, title?: string): Promise<AiCoachThreadDto>;
  getThreadById(userId: string, threadId: string): Promise<AiCoachThreadDto | null>;
  listThreads(userId: string, options?: { limit?: number; cursor?: string }): Promise<AiCoachThreadDto[]>;
  updateThreadTitle(userId: string, threadId: string, title: string): Promise<AiCoachThreadDto | null>;
  deleteThread(userId: string, threadId: string): Promise<boolean>;

  // Messages
  appendMessage(
    userId: string,
    threadId: string,
    data: { role: "user" | "assistant"; content: string; createdAt?: Date }
  ): Promise<AiCoachMessageDto>;
  listMessages(
    userId: string,
    threadId: string,
    options?: { limit?: number; cursor?: string }
  ): Promise<AiThreadMessagesResponse>;

  // Usage
  recordUsage(data: RecordUsageParams): Promise<AiCoachUsageRecordDto>;
  getUserUsageSummary(userId: string, options?: { since?: Date }): Promise<AiUsageSummaryDto>;

  // Rate Limiting
  checkAndConsumeRateLimit(
    userId: string,
    options?: { maxPerMinute?: number; maxPerHour?: number; now?: Date }
  ): Promise<AiRateLimitStatusDto>;
}

