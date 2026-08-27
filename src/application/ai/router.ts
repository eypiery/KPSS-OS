import type { AiModelRole } from "./models";

/**
 * AI-COACH-MULTI-MODEL-A — AiModelRouter.
 *
 * SUNUCU KONTROLLÜ, DETERMİNİSTİK yönlendirme. İstemci asla model/sağlayıcı/
 * route seçemez — yalnızca kullanıcı niyeti (mesaj metni + isteğe bağlı
 * fotoğraf) sunucuya ulaşır, rota seçimini TAMAMEN bu modül yapar.
 *
 * Varsayılan davranış: rutin bir soru TEK model çağrısı (Lightning)
 * gerektirir. Yalnızca gerçekten yüksek etkili/çok faktörlü planlama
 * istekleri Ultra + eleştirmen (critic) eleştiri hattını tetikler — "her
 * isteği tüm modellere sor" ANTİ-DESENİ kasıtlı olarak uygulanmaz. Router
 * yalnızca ROL adlarını bilir ("critic") — hangi sağlayıcı/model bu role
 * karşılık geldiği tamamen `models.ts` kataloğunun sorumluluğundadır.
 *
 * Gelecekte öğrenilmiş/LLM-tabanlı yönlendirme değerlendirilebilir; bu
 * ilk sürüm BİLEREK deterministik ve test edilebilir tutulur.
 */

export type AiRoute = "fast" | "deep" | "deep_with_critic" | "vision";

export type RoutingDecision = {
  route: AiRoute;
  /** Bu isteği asıl üretecek rol. */
  primaryRole: AiModelRole;
  /** Yalnızca `deep_with_critic` rotasında dolu. */
  criticRole?: AiModelRole;
  /** Yönlendirme kararının nedeni (tanılama/log amaçlı, kullanıcıya gösterilmez). */
  reason: string;
};

const PLANNING_SIGNALS = [
  "haftalık",
  "hafta planla",
  "haftaya",
  "gelecek hafta",
  "önümüzdeki hafta",
  "aylık plan",
  "ay planla",
  "sınav stratejisi",
  "strateji",
  "önceliklendir",
  "programımı güncelle",
  "çalışma planı",
];

/**
 * AI-COACH-POLISH-A — "hafta" kökü Türkçe'de birçok çekim alır (haftayı,
 * haftaya, haftalık, haftanın, haftası, bu hafta, gelecek hafta...) ve bunların
 * hepsini tek tek listelemek kırılgandır ("Bu haftayı nasıl planlamalıyım?"
 * gibi doğal ifadeler PLANNING_SIGNALS'daki tam öbeklerin HİÇBİRİYLE
 * eşleşmiyordu — gerçek QA bulgusu). Bunun yerine KÖK-tabanlı, iki parçalı
 * bir kural kullanılır: mesaj "hafta" kökünü VE bir planlama fiilini/adını
 * ("plan"/"program") birlikte içeriyorsa, tam cümle biçiminden bağımsız
 * olarak planlama isteği sayılır. Tek başına "hafta" (ör. "bu hafta nasıl
 * geçti?") veya tek başına "plan" yeterli DEĞİLDİR — rutin sorularda yanlış
 * pozitifi önler (bkz. router.test.ts "fast" kalması gereken örnekler).
 */
const WEEK_STEM = "hafta";
const PLANNING_VERB_STEMS = ["plan", "program"];

function mentionsWeeklyPlanningIntent(message: string): boolean {
  return message.includes(WEEK_STEM) && PLANNING_VERB_STEMS.some((stem) => message.includes(stem));
}

const STRATEGY_SIGNALS = ["sınav stratejisi", "strateji", "risk analizi"];

/** Farklı KPSS veri kategorilerine referans — birden fazlası "çok faktörlü" analiz anlamına gelir. */
const DATA_SOURCE_SIGNALS: Record<string, string[]> = {
  exams: ["deneme", "denemelerim", "denemelerimi"],
  wrongAnswers: ["yanlış", "yanlışlarım", "yanlışlarımı"],
  spacedRepetition: ["tekrar kuyruğu", "tekrarlarım", "tekrar listesi"],
  topics: ["zayıf konu", "konularım", "konu performans"],
  performance: ["performans", "net ortalama", "genel durum"],
};

const DEEP_ANALYSIS_SIGNALS = ["analiz et", "detaylı analiz", "derinlemesine", "kapsamlı değerlendirme"];

/** Çok uzun/karmaşık serbest metin girdileri, anahtar kelime olmasa bile "derin" tarafa eğilim gösterir. */
const LONG_MESSAGE_THRESHOLD = 220;

function includesAny(message: string, signals: string[]): boolean {
  return signals.some((signal) => message.includes(signal));
}

function countDistinctDataSources(message: string): number {
  return Object.values(DATA_SOURCE_SIGNALS).filter((signals) => includesAny(message, signals)).length;
}

/**
 * Rota kararını verir. Saf fonksiyon — I/O yok, tamamen deterministik,
 * doğrudan birim test edilebilir.
 */
export function routeAiCoachRequest(input: { message: string; hasImage: boolean }): RoutingDecision {
  const normalized = input.message.trim().toLocaleLowerCase("tr-TR");

  if (input.hasImage) {
    return {
      route: "vision",
      primaryRole: "vision",
      reason: "Fotoğraf eki içeriyor — çok-modlu (Muse Glimmer) rotası.",
    };
  }

  const isPlanningRequest = includesAny(normalized, PLANNING_SIGNALS) || mentionsWeeklyPlanningIntent(normalized);
  const isStrategyRequest = includesAny(normalized, STRATEGY_SIGNALS);
  const distinctDataSources = countDistinctDataSources(normalized);
  const isDeepAnalysisRequest = includesAny(normalized, DEEP_ANALYSIS_SIGNALS);
  const isLongMessage = normalized.length > LONG_MESSAGE_THRESHOLD;

  const isHighImpactPlan = isStrategyRequest || (isPlanningRequest && distinctDataSources >= 2);
  if (isHighImpactPlan) {
    return {
      route: "deep_with_critic",
      primaryRole: "deepReasoning",
      criticRole: "critic",
      reason: `Yüksek etkili/çok faktörlü planlama sinyali (planlama=${isPlanningRequest}, strateji=${isStrategyRequest}, veri kaynağı sayısı=${distinctDataSources}).`,
    };
  }

  const isDeepWorthy = isPlanningRequest || isDeepAnalysisRequest || distinctDataSources >= 1 || isLongMessage;
  if (isDeepWorthy) {
    return {
      route: "deep",
      primaryRole: "deepReasoning",
      reason: `Tekil derin analiz/planlama sinyali (planlama=${isPlanningRequest}, analiz=${isDeepAnalysisRequest}, veri kaynağı=${distinctDataSources}, uzun mesaj=${isLongMessage}).`,
    };
  }

  return {
    route: "fast",
    primaryRole: "fastCoach",
    reason: "Rutin soru — varsayılan hızlı model.",
  };
}
