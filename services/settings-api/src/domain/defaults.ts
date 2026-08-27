/**
 * @fileoverview Default values and helpers for Settings domain.
 * Derived from canonical KPSS product specifications.
 */

import type { ThemePreference, UserSettingsDto } from "@kpss/contracts";
import type { SubjectWeight } from "./types.js";

export const DEFAULT_EXAM_DATE = "2026-10-04";
export const DEFAULT_TARGET_NET_TOTAL = 90.00;
export const DEFAULT_DAILY_REVIEW_CAP = 40;
export const DEFAULT_SR_DEBT_THRESHOLD = 15;
export const DEFAULT_THEME: ThemePreference = "dark";

export function computeDefaultTargetNets(
  subjectWeights: SubjectWeight[],
  targetNetTotal: number,
): Record<string, number> {
  const targetNets: Record<string, number> = {};
  const totalWeight = subjectWeights.reduce((acc, s) => acc + s.examQuestionCount, 0) || 120;
  for (const s of subjectWeights) {
    targetNets[s.id] = Number(((s.examQuestionCount / totalWeight) * targetNetTotal).toFixed(2));
  }
  return targetNets;
}

export function createDefaultSettingsDto(
  userId: string,
  overrides?: Partial<UserSettingsDto>,
): UserSettingsDto {
  const now = new Date().toISOString();
  return {
    userId,
    examDate: overrides?.examDate ?? DEFAULT_EXAM_DATE,
    targetNetTotal: overrides?.targetNetTotal ?? DEFAULT_TARGET_NET_TOTAL,
    targetNets: overrides?.targetNets ?? {},
    dailyReviewCap: overrides?.dailyReviewCap ?? DEFAULT_DAILY_REVIEW_CAP,
    srDebtThreshold: overrides?.srDebtThreshold ?? DEFAULT_SR_DEBT_THRESHOLD,
    theme: overrides?.theme ?? DEFAULT_THEME,
    createdAt: now,
    updatedAt: now,
  };
}
