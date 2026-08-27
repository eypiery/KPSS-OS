/**
 * @fileoverview Data Transfer Objects (DTOs) and contracts for KPSS-OS AI Service.
 * Strict boundary: zero provider SDKs, zero secrets, zero server actions.
 */

import type { ComponentHealthCheck, HealthStatus } from "./game.js";

export type AiMessageRole = "user" | "assistant" | "system";

export interface AiConversationMessageDto {
  role: AiMessageRole;
  content: string;
}

export interface AiUsageDto {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AiModelInvocationDto {
  role: string;
  provider: string;
  model: string;
  status: "success" | "fallback" | "timeout" | "safety_rejected" | "provider_error";
  latencyMs: number;
  usage?: AiUsageDto;
  errorMessage?: string;
}

export interface AiChatRequest {
  message: string;
  systemPrompt?: string;
  messages?: AiConversationMessageDto[];
  imageDataUrl?: string;
  stream?: boolean;
}

export interface AiChatResponse {
  content: string;
  provider: string;
  model: string;
  latencyMs: number;
  usage?: AiUsageDto;
  invocations?: AiModelInvocationDto[];
}

export type AiStreamEvent =
  | { type: "token"; text: string }
  | {
      type: "done";
      content: string;
      provider: string;
      model: string;
      usage?: AiUsageDto;
      invocations?: AiModelInvocationDto[];
    }
  | { type: "error"; message: string; code?: string };

export interface AiHealthResponse {
  status: HealthStatus;
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  checks?: Record<string, ComponentHealthCheck>;
}

export interface AiMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  capabilities: {
    textGeneration: boolean;
    vision: boolean;
    safety: boolean;
    streaming: boolean;
  };
}
