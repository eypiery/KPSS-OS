/**
 * AI-COACH-MULTI-MODEL-A — Merkezi NVIDIA Build Model Kataloğu.
 * Yalnızca güvenli metadata içerir (sağlayıcı, model id, yetenek, üretim
 * varsayılanları). Sır barındırmaz. Model id'leri ortam değişkeniyle
 * override edilebilir; olmadığında güvenli varsayılana düşer.
 */

import {
  AI_COACH_DEFAULT_TEMPERATURE,
  AI_COACH_MAX_OUTPUT_TOKENS,
} from "./config";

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

export type AiModelCatalogEntry = {
  role: AiModelRole;
  provider: "nvidia_nim";
  capability: AiModelCapability;
  /** Ortam değişkeni tanımlı değilse kullanılan güvenli varsayılan model id. */
  defaultModelId: string;
  /** Bu rol için model id'sini override eden ortam değişkeni adı. */
  envVar: string;
  maxOutputTokens: number;
  defaultTemperature: number;
};

/**
 * NVIDIA Build resmi model rolleri (bkz. AI-COACH-MULTI-MODEL-A fazı).
 * Her rol TEK bir görev sınıfına hizmet eder — router bu kataloğu kullanarak
 * bir role karşılık gelen model id'sini çözer, asla istemciden gelen bir
 * değeri kullanmaz.
 */
const AI_MODEL_CATALOG: Record<AiModelRole, AiModelCatalogEntry> = {
  fastCoach: {
    role: "fastCoach",
    provider: "nvidia_nim",
    capability: "text-generation",
    defaultModelId: "nvidia/nemotron-3.5-lightning-30b-a3b",
    envVar: "AI_MODEL_FAST",
    maxOutputTokens: AI_COACH_MAX_OUTPUT_TOKENS,
    defaultTemperature: AI_COACH_DEFAULT_TEMPERATURE,
  },
  deepReasoning: {
    role: "deepReasoning",
    provider: "nvidia_nim",
    capability: "text-generation",
    defaultModelId: "nvidia/nemotron-3-ultra-550b-a55b",
    envVar: "AI_MODEL_REASONING",
    maxOutputTokens: AI_COACH_MAX_OUTPUT_TOKENS,
    defaultTemperature: 0.5,
  },
  critic: {
    role: "critic",
    provider: "nvidia_nim",
    capability: "text-generation",
    defaultModelId: "deepseek-ai/deepseek-v4-flash-0731",
    envVar: "AI_MODEL_CRITIC",
    maxOutputTokens: AI_COACH_MAX_OUTPUT_TOKENS,
    defaultTemperature: 0.4,
  },
  vision: {
    role: "vision",
    provider: "nvidia_nim",
    capability: "vision",
    defaultModelId: "meta/muse-glimmer-30b",
    envVar: "AI_MODEL_VISION",
    maxOutputTokens: AI_COACH_MAX_OUTPUT_TOKENS,
    defaultTemperature: AI_COACH_DEFAULT_TEMPERATURE,
  },
  embedding: {
    role: "embedding",
    provider: "nvidia_nim",
    capability: "embedding",
    defaultModelId: "nvidia/nemotron-3-embed-1b",
    envVar: "AI_MODEL_EMBEDDING",
    maxOutputTokens: 0,
    defaultTemperature: 0,
  },
  safety: {
    role: "safety",
    provider: "nvidia_nim",
    capability: "safety",
    defaultModelId: "nvidia/nemotron-3.5-content-safety",
    envVar: "AI_MODEL_SAFETY",
    maxOutputTokens: 128,
    defaultTemperature: 0.01,
  },
};

export function getModelCatalogEntry(role: AiModelRole): AiModelCatalogEntry {
  return AI_MODEL_CATALOG[role];
}

/** İlgili rol için nihai model id'sini çözer: ortam değişkeni > güvenli varsayılan. */
export function resolveModelId(role: AiModelRole): string {
  const entry = AI_MODEL_CATALOG[role];
  const envValue = process.env[entry.envVar];
  return envValue && envValue.trim().length > 0 ? envValue.trim() : entry.defaultModelId;
}

export function listAiModelRoles(): AiModelRole[] {
  return Object.keys(AI_MODEL_CATALOG) as AiModelRole[];
}
