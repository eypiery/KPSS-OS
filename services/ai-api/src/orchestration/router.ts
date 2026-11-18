import type { AiModelRole } from "../domain/types.js";

/**
 * W10-A1 — the orchestration router, ported VERBATIM from Core `src/application/ai/router.ts` (136 lines; Core is the
 * production reference, D-W10-4). Server-controlled, deterministic keyword routing: the client never picks a model or a
 * route. A routine question costs one model call; only high-impact multi-factor planning triggers the
 * Ultra + critic pipeline. `src/test/w10-orchestration-parity.test.ts` (c) pins the same role for every input of
 * Core's `router.test.ts`.
 *
 * The old 66-line `domain/router.ts` keeps serving `/v1/chat` until W10-A2 re-hosts it on this router.
 */

export type AiRoute = "fast" | "deep" | "deep_with_critic" | "vision";

export type RoutingDecision = {
  route: AiRoute;
  /** The role that produces this request's answer. */
  primaryRole: AiModelRole;
  /** Only set on the `deep_with_critic` route. */
  criticRole?: AiModelRole;
  /** Why (diagnostics/logging only, never shown to the learner). */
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

/** Stem rule: "hafta" together with a planning stem ("plan"/"program") is a planning request; neither alone is. */
const WEEK_STEM = "hafta";
const PLANNING_VERB_STEMS = ["plan", "program"];

function mentionsWeeklyPlanningIntent(message: string): boolean {
  return message.includes(WEEK_STEM) && PLANNING_VERB_STEMS.some((stem) => message.includes(stem));
}

const STRATEGY_SIGNALS = ["sınav stratejisi", "strateji", "risk analizi"];

/** References to distinct KPSS data categories; more than one means a multi-factor analysis. */
const DATA_SOURCE_SIGNALS: Record<string, string[]> = {
  exams: ["deneme", "denemelerim", "denemelerimi"],
  wrongAnswers: ["yanlış", "yanlışlarım", "yanlışlarımı"],
  spacedRepetition: ["tekrar kuyruğu", "tekrarlarım", "tekrar listesi"],
  topics: ["zayıf konu", "konularım", "konu performans"],
  performance: ["performans", "net ortalama", "genel durum"],
};

const DEEP_ANALYSIS_SIGNALS = ["analiz et", "detaylı analiz", "derinlemesine", "kapsamlı değerlendirme"];

/** Very long free text leans "deep" even without a keyword. */
const LONG_MESSAGE_THRESHOLD = 220;

function includesAny(message: string, signals: string[]): boolean {
  return signals.some((signal) => message.includes(signal));
}

function countDistinctDataSources(message: string): number {
  return Object.values(DATA_SOURCE_SIGNALS).filter((signals) => includesAny(message, signals)).length;
}

/** The routing decision. Pure: no I/O, fully deterministic. */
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
