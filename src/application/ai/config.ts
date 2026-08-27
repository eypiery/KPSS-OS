/**
 * AI-COACH-BACKEND-A — Merkezi Sunucu-Taraflı AI Yapılandırması ve Sınırları.
 * Model veya sağlayıcı değişiklikleri bu merkezden yönetilir.
 */

export const DEFAULT_AI_PROVIDER = "nvidia_nim" as const;
export const DEFAULT_AI_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b" as const;
export const NVIDIA_NIM_DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";

export const KPSS_COACH_PROMPT_VERSION = "v1" as const;

/** Model parametreleri (paylaşılan geriye dönük varsayılan — rol-bazlı bütçeler `models.ts`tedir) */
export const AI_COACH_MAX_OUTPUT_TOKENS = 1_024;
export const AI_COACH_DEFAULT_TEMPERATURE = 0.6;
export const AI_PROVIDER_DEFAULT_TIMEOUT_MS = 30_000;

/**
 * AI-COACH-LATENCY-A — eleştiri hattının SENTEZ adımı `fastCoach` sağlayıcısını
 * KULLANIR ama kendi bütçesi rutin `fastCoach` yanıtlarından FARKLIDIR (iki
 * girdiyi tek tutarlı yanıta birleştirmek, adayı olduğu gibi tekrarlamaktan
 * daha fazla yer ister). Bu yüzden rol kataloğundan AYRI, çağrı-bazında
 * override edilen tek bir sabittir.
 */
export const AI_SYNTHESIS_MAX_OUTPUT_TOKENS = 1_024;

/** Hız sınırları (kullanıcı başına) */
export const AI_RATE_LIMIT_PER_MINUTE = 5;
export const AI_RATE_LIMIT_PER_HOUR = 30;

/**
 * AI-COACH-LATENCY-A — rota-bazlı konuşma geçmişi penceresi. Rutin (fast)
 * istekler daha küçük, sınırlı bir pencereyle prompt token hacmini azaltır;
 * derin/eleştirmen rotaları biraz daha geniş (ama YİNE DE SINIRLI) bir
 * pencereye izin verir. Veritabanındaki geçmiş asla silinmez/kısaltılmaz —
 * yalnızca MODELE gönderilen pencere boyutu değişir. Sınırsız geçmiş YOK,
 * OFFSET sayfalama değişikliği YOK.
 *
 * AI-COACH-TTFT-A — FAST 6→4'e düşürüldü: rutin "bugün ne çalışayım?" tarzı
 * sorular ve bunların doğal takip soruları ("peki önce hangisinden
 * başlayayım?") pratikte yalnızca EN SON asistan-kullanıcı alışverişine
 * ihtiyaç duyar — 4 mesaj (2 tur) bunu rahatça karşılar. Güncel kullanıcı
 * mesajı bu sınırdan BAĞIMSIZ olarak HER ZAMAN gönderilir (bkz. `coach.ts`
 * — geçmiş sorgusu mesaj KAYDINDAN SONRA çalışır, bu yüzden mevcut mesaj
 * döndürülen `historyLimit` satırın SONUNCUSUDUR, asla düşmez). Bkz.
 * `coach-history-budget.test.ts` — takip senaryosu doğrulaması.
 */
export const AI_COACH_FAST_HISTORY_MESSAGE_LIMIT = 4;
export const AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT = 12;
/** @deprecated Rota-bazlı sınırlar için `AI_COACH_FAST_HISTORY_MESSAGE_LIMIT`/`AI_COACH_DEEP_HISTORY_MESSAGE_LIMIT` kullanın. Geriye dönük uyumluluk için korunur. */
export const AI_COACH_HISTORY_MESSAGE_LIMIT = 10;

/** Konuşma geçmişi ve bağlam boyut sınırları (DEEP_CONTEXT — tam bağlam) */
export const AI_COACH_CONTEXT_DAYS = 14;
export const AI_COACH_CONTEXT_MAX_EXAMS = 5;
export const AI_COACH_CONTEXT_MAX_WEAK_TOPICS = 7;
export const AI_COACH_CONTEXT_MAX_DUE_REVIEWS = 10;

/** FAST_CONTEXT / VISION_CONTEXT — hafif profil, yalnızca birkaç öncelikli konu. */
export const AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS = 3;
