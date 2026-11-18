/**
 * @fileoverview NVIDIA Build Model Catalog & Configuration in standalone AI service.
 * Server-authoritative routing and explicit bounded timeouts.
 */

import type { AiModelRole, AiModelCapability } from "./types.js";

export interface AiModelCatalogEntry {
  role: AiModelRole;
  provider: "nvidia_nim";
  capability: AiModelCapability;
  defaultModelId: string;
  envVar: string;
  maxOutputTokens: number;
  defaultTemperature: number;
  timeoutMs: number;
}

export const AI_MODEL_CATALOG: Record<AiModelRole, AiModelCatalogEntry> = {
  fastCoach: {
    role: "fastCoach",
    provider: "nvidia_nim",
    capability: "text-generation",
    defaultModelId: "nvidia/nemotron-3.5-lightning-30b-a3b",
    envVar: "AI_MODEL_FAST",
    maxOutputTokens: 512,
    defaultTemperature: 0.7,
    timeoutMs: 30_000,
  },
  deepReasoning: {
    role: "deepReasoning",
    provider: "nvidia_nim",
    capability: "text-generation",
    defaultModelId: "nvidia/nemotron-3-ultra-550b-a55b",
    envVar: "AI_MODEL_REASONING",
    maxOutputTokens: 1536,
    defaultTemperature: 0.5,
    timeoutMs: 60_000,
  },
  critic: {
    role: "critic",
    provider: "nvidia_nim",
    capability: "text-generation",
    defaultModelId: "openai/gpt-oss-20b",
    envVar: "AI_MODEL_CRITIC",
    maxOutputTokens: 512,
    defaultTemperature: 0.4,
    timeoutMs: 90_000,
  },
  vision: {
    role: "vision",
    provider: "nvidia_nim",
    capability: "vision",
    defaultModelId: "meta/muse-glimmer-30b",
    envVar: "AI_MODEL_VISION",
    maxOutputTokens: 2048,
    defaultTemperature: 0.95,
    timeoutMs: 90_000,
  },
  embedding: {
    role: "embedding",
    provider: "nvidia_nim",
    capability: "embedding",
    defaultModelId: "nvidia/nemotron-3-embed-1b",
    envVar: "AI_MODEL_EMBEDDING",
    maxOutputTokens: 0,
    defaultTemperature: 0,
    timeoutMs: 90_000,
  },
  safety: {
    role: "safety",
    provider: "nvidia_nim",
    capability: "safety",
    defaultModelId: "nvidia/nemotron-3.5-content-safety",
    envVar: "AI_MODEL_SAFETY",
    maxOutputTokens: 128,
    defaultTemperature: 0.01,
    timeoutMs: 60_000,
  },
};

export function getModelCatalogEntry(role: AiModelRole): AiModelCatalogEntry {
  return AI_MODEL_CATALOG[role];
}

export function resolveModelId(role: AiModelRole): string {
  const entry = AI_MODEL_CATALOG[role];
  const envValue = process.env[entry.envVar];
  return envValue && envValue.trim().length > 0 ? envValue.trim() : entry.defaultModelId;
}

export function resolveTimeoutMs(role: AiModelRole): number {
  return AI_MODEL_CATALOG[role].timeoutMs;
}

/**
 * W10-A1 — merged in place from Core `src/application/ai/models.ts` (additive; C13 keeps the catalog at this path).
 * The role set, model ids, env override names, token budgets and timeouts already equal Core's catalog
 * (`src/test/w10-orchestration-parity.test.ts` pins it). The one Core difference, the text temperature, is applied by
 * the coach provider factory (`AI_COACH_DEFAULT_TEMPERATURE`), so `/v1/chat` keeps its current behaviour.
 */
export function listAiModelRoles(): AiModelRole[] {
  return Object.keys(AI_MODEL_CATALOG) as AiModelRole[];
}
