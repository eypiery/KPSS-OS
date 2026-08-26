/**
 * AI-COACH-BACKEND-A — Merkezi Sunucu-Taraflı AI Yapılandırması ve Sınırları.
 * Model veya sağlayıcı değişiklikleri bu merkezden yönetilir.
 */

export const DEFAULT_AI_PROVIDER = "nvidia_nim" as const;
export const DEFAULT_AI_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b" as const;
export const NVIDIA_NIM_DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";

export const KPSS_COACH_PROMPT_VERSION = "v1" as const;

/** Model parametreleri */
export const AI_COACH_MAX_OUTPUT_TOKENS = 1_024;
export const AI_COACH_DEFAULT_TEMPERATURE = 0.6;
export const AI_PROVIDER_DEFAULT_TIMEOUT_MS = 30_000;

/** Hız sınırları (kullanıcı başına) */
export const AI_RATE_LIMIT_PER_MINUTE = 5;
export const AI_RATE_LIMIT_PER_HOUR = 30;

/** Konuşma geçmişi ve bağlam boyut sınırları */
export const AI_COACH_HISTORY_MESSAGE_LIMIT = 10;
export const AI_COACH_CONTEXT_DAYS = 14;
export const AI_COACH_CONTEXT_MAX_EXAMS = 5;
export const AI_COACH_CONTEXT_MAX_WEAK_TOPICS = 7;
export const AI_COACH_CONTEXT_MAX_DUE_REVIEWS = 10;
