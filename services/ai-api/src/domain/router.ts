/**
 * @fileoverview Server-Authoritative AI Route Decision Engine.
 * Deterministic routing based on message intent; client CANNOT pick raw model strings.
 */

import type { AiModelRole } from "./types.js";

export type AiRoute = "FAST_ROUTINE" | "DEEP_PLANNING" | "VISION_OCR";

export interface AiRoutingDecision {
  route: AiRoute;
  primaryRole: AiModelRole;
  fallbackRole?: AiModelRole;
  requiresCritic: boolean;
  reason: string;
}

const DEEP_INTENT_PATTERNS = [
  /plan/i,
  /program/i,
  /strateji/i,
  /haftal[ıi]k/i,
  /ayl[ıi]k/i,
  /analiz/i,
  /neden\s+yanl[ıi][sş]/i,
  /net\s+art/i,
  /deneme\s+de[gğ]erlendir/i,
  /nas[ıi]l\s+çal[ıi][sş]/i,
  /hedef/i,
];

export function routeAiCoachRequest(input: {
  message: string;
  hasImage?: boolean;
}): AiRoutingDecision {
  if (input.hasImage) {
    return {
      route: "VISION_OCR",
      primaryRole: "vision",
      fallbackRole: "fastCoach",
      requiresCritic: false,
      reason: "Image attached; routed to Vision NIM with Fast fallback",
    };
  }

  const msg = input.message.trim();
  const isDeepIntent = DEEP_INTENT_PATTERNS.some((pattern) => pattern.test(msg));

  if (isDeepIntent) {
    return {
      route: "DEEP_PLANNING",
      primaryRole: "deepReasoning",
      fallbackRole: "fastCoach",
      requiresCritic: true,
      reason: "Strategic/analytical question; routed to Deep Reasoning + Critic pipeline",
    };
  }

  return {
    route: "FAST_ROUTINE",
    primaryRole: "fastCoach",
    fallbackRole: "deepReasoning",
    requiresCritic: false,
    reason: "Routine study query; routed to Fast Coach NIM",
  };
}
