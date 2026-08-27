/**
 * @fileoverview Server-authoritative scoring engine for KPSS-OS Game Service.
 * Implements deterministic scoring formulas: 100 base points, progressive combo bonuses, perfect run bonus.
 */

import type { ServerGameAnswer, ServerGameResultSummary } from "./types.js";

export const BASE_POINTS = 100;
export const COMBO_STEP = 25;
export const MAX_COMBO_BONUS = 200;
export const PERFECT_RUN_BONUS = 250;

/**
 * Calculates progressive combo bonus for consecutive correct answers.
 * Reaches maximum cap at combo = 9.
 */
export function calculateComboBonus(combo: number): number {
  if (combo <= 1) return 0;
  return Math.min(MAX_COMBO_BONUS, (combo - 1) * COMBO_STEP);
}

/**
 * Calculates score awarded for a single answered item.
 * Incorrect / timed out answers award 0 points (no negative penalty).
 */
export function calculatePoints(isCorrect: boolean, comboAfter: number): number {
  if (!isCorrect) return 0;
  return BASE_POINTS + calculateComboBonus(comboAfter);
}

/**
 * Summarizes the final authoritative score, counts, accuracy, and bonuses for a session.
 */
export function summarizeSession(
  answers: ServerGameAnswer[],
  totalItemCount: number
): ServerGameResultSummary {
  const correctCount = answers.filter((a) => a.isCorrect).length;
  const wrongCount = answers.length - correctCount;
  const bestCombo = answers.reduce((best, a) => Math.max(best, a.comboAfter), 0);

  const basePoints = correctCount * BASE_POINTS;
  const comboPoints = answers.reduce(
    (total, a) => total + (a.isCorrect ? calculateComboBonus(a.comboAfter) : 0),
    0
  );

  const isPerfect =
    totalItemCount > 0 &&
    correctCount === totalItemCount &&
    answers.length === totalItemCount;

  const perfectBonus = isPerfect ? PERFECT_RUN_BONUS : 0;
  const totalScore = basePoints + comboPoints + perfectBonus;
  const accuracy =
    answers.length === 0 ? 0 : Math.round((correctCount / answers.length) * 100);

  return {
    correctCount,
    wrongCount,
    accuracy,
    bestCombo,
    basePoints,
    comboPoints,
    perfectBonus,
    totalScore,
    isPerfect,
  };
}
