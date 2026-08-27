/**
 * @fileoverview Spaced Repetition (SR) Fixed Ladder Domain Engine (1 -> 3 -> 7 -> 14 -> 30).
 * Implements deterministic schedule transitions and level score derivations.
 */

import type { SrItemStatus, SrReviewResult, SrStep } from "@kpss/contracts";

export interface SrTransition {
  stepAfter: SrStep;
  nextReviewDate: string;
  statusAfter: "aktif" | "kalici";
  lapseCountDelta: 0 | 1;
}

const STEP_LADDER: readonly SrStep[] = [1, 3, 7, 14, 30];

export function addDaysToDate(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function nextRung(step: SrStep): SrStep {
  const index = STEP_LADDER.indexOf(step);
  return STEP_LADDER[Math.min(index + 1, STEP_LADDER.length - 1)];
}

export function transitionSrItem(input: {
  currentStep: SrStep;
  today: string;
  result: SrReviewResult;
}): SrTransition {
  const { currentStep, today, result } = input;

  if (result === "unuttum") {
    return {
      stepAfter: 1,
      nextReviewDate: addDaysToDate(today, 1),
      statusAfter: "aktif",
      lapseCountDelta: 1,
    };
  }

  if (result === "kismen") {
    return {
      stepAfter: currentStep,
      nextReviewDate: addDaysToDate(today, 2),
      statusAfter: "aktif",
      lapseCountDelta: 0,
    };
  }

  // hatirladim
  if (currentStep === 30) {
    return {
      stepAfter: 30,
      nextReviewDate: today,
      statusAfter: "kalici",
      lapseCountDelta: 0,
    };
  }

  const stepAfter = nextRung(currentStep);
  return {
    stepAfter,
    nextReviewDate: addDaysToDate(today, stepAfter),
    statusAfter: "aktif",
    lapseCountDelta: 0,
  };
}

export function srStepToLevelScore(step: SrStep, status: SrItemStatus): number {
  if (status === "kalici") return 100;
  const index = STEP_LADDER.indexOf(step);
  return (index + 1) * 20;
}
