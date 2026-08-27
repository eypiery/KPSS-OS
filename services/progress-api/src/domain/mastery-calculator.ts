/**
 * @fileoverview Domain Mastery Score Calculator.
 *
 * Formula:
 *   mastery = w_s * last50AccuracyPct + w_r * srLevelScore + w_d * examNormPerf
 *
 * Default weights: ws=0.5, wr=0.3, wd=0.2 (without exam: ws=0.625, wr=0.375, wd=0).
 */

import type { MasteryComponentsDto } from "@kpss/contracts";

const WEIGHTS_WITH_EXAM = { ws: 0.5, wr: 0.3, wd: 0.2 } as const;
const WEIGHTS_WITHOUT_EXAM = { ws: 0.625, wr: 0.375, wd: 0 } as const;

export interface MasteryCalculationResult {
  score: number;
  components: MasteryComponentsDto;
}

export function calculateMasteryScore(input: {
  last50AccuracyPct: number;
  srLevelScore: number;
  examNormPerf: number | null;
}): MasteryCalculationResult {
  const { last50AccuracyPct, srLevelScore, examNormPerf } = input;
  const weights = examNormPerf === null ? WEIGHTS_WITHOUT_EXAM : WEIGHTS_WITH_EXAM;

  const score =
    weights.ws * last50AccuracyPct + weights.wr * srLevelScore + weights.wd * (examNormPerf ?? 0);

  return {
    score: Math.round(score),
    components: {
      accuracy: last50AccuracyPct,
      srLevel: srLevelScore,
      exam: examNormPerf,
      weights: { ...weights },
    },
  };
}
