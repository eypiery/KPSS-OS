/**
 * AI-COACH-MULTI-MODEL-A — Merkezi NVIDIA Build Model Kataloğu.
 * Yalnızca güvenli metadata içerir (sağlayıcı, model id, yetenek, üretim
 * varsayılanları). Sır barındırmaz. Model id'leri ortam değişkeniyle
 * override edilebilir; olmadığında güvenli varsayılana düşer.
 */

import { AI_COACH_DEFAULT_TEMPERATURE } from "./config";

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
  /**
   * AI-COACH-NVIDIA-COMPAT-A — role/yeteneğe özgü sınırlı zaman aşımı.
   * Tek bir evrensel 30sn, NVIDIA Build ücretsiz uç noktalarının soğuk
   * başlangıç/yoğun-reasoning gecikmesi için yetersiz kaldı (canlı smoke
   * bulgusu). Değerler merkezi burada tutulur — sunucu-taraflı, istemciye
   * ASLA açılmaz, sonsuz bekleme YOKTUR (her rolün kendi sınırı var).
   */
  timeoutMs: number;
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
    // AI-COACH-LATENCY-A — rutin yanıtlar kısa/uygulanabilir olmalı (sistem
    // istemi zaten "en fazla 1-5 madde" kuralını dayatıyor); 1024→512 hem
    // çıktı üretim süresini hem NVIDIA fatura/kotasını azaltır, cevap
    // kalitesini pratikte etkilemez (rutin soru zaten kısa yanıt gerektirir).
    maxOutputTokens: 512,
    defaultTemperature: AI_COACH_DEFAULT_TEMPERATURE,
    timeoutMs: 30_000,
  },
  deepReasoning: {
    role: "deepReasoning",
    provider: "nvidia_nim",
    capability: "text-generation",
    defaultModelId: "nvidia/nemotron-3-ultra-550b-a55b",
    envVar: "AI_MODEL_REASONING",
    // Derin planlama/analiz için 1024 dar kalabiliyordu (çok maddeli haftalık
    // tablo gibi çıktılar) — 1536'ya çıkarıldı, hâlâ SINIRLI (sonsuz değil).
    maxOutputTokens: 1_536,
    defaultTemperature: 0.5,
    timeoutMs: 60_000,
  },
  critic: {
    role: "critic",
    provider: "nvidia_nim",
    capability: "text-generation",
    // AI-COACH-MODEL-STACK-CLOSE-A — deepseek-ai/deepseek-v4-flash-0731'den
    // değiştirildi: `reasoning_effort:"high"` küçük/orta bütçelerde nihai
    // `content`i tamamen tüketip boş yanıt üretiyordu (canlı bulgular, bkz.
    // AI-COACH-NVIDIA-COMPAT-A raporu). openai/gpt-oss-20b bağımsız bir model
    // ailesi, NVIDIA Build barındırılan ücretsiz uç nokta, kısa/bağımsız
    // eleştiri için uygun boyutta bir reasoning modeli.
    defaultModelId: "openai/gpt-oss-20b",
    envVar: "AI_MODEL_CRITIC",
    // AI-COACH-LATENCY-A — eleştirmen yalnızca KISA, madde-madde bir eleştiri
    // üretir (bkz. `buildCriticReviewPrompt`), dev bir ikinci yanıt DEĞİL.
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
    // Resmi sözleşim: max_tokens varsayılanı 2048, reasoning bu bütçeyi
    // NİHAİ yanıtla PAYLAŞIR — 1024'lük genel sohbet bütçesi yetersiz kalıp
    // boş içerik üretebiliyordu (canlı smoke bulgusu). 2048 = resmi varsayılan.
    maxOutputTokens: 2048,
    // Resmi sözleşim: "the recommended pair is temperature 0.95 with top_p 1.0.
    // Greedy decoding measurably degrades it."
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

/** İlgili rol için nihai model id'sini çözer: ortam değişkeni > güvenli varsayılan. */
export function resolveModelId(role: AiModelRole): string {
  const entry = AI_MODEL_CATALOG[role];
  const envValue = process.env[entry.envVar];
  return envValue && envValue.trim().length > 0 ? envValue.trim() : entry.defaultModelId;
}

export function listAiModelRoles(): AiModelRole[] {
  return Object.keys(AI_MODEL_CATALOG) as AiModelRole[];
}

/** İlgili rol için sınırlı zaman aşımını döner. Sunucu-taraflıdır, istemciye asla açılmaz. */
export function resolveTimeoutMs(role: AiModelRole): number {
  return AI_MODEL_CATALOG[role].timeoutMs;
}
