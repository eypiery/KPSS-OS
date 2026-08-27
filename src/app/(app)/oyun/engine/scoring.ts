import type { AnswerRecord } from "./types";

/**
 * PUANLAMA — tek, anlaşılır, deterministik kural.
 *
 * Doğru cevap        : 100 puan
 * Kombo bonusu       : (kombo - 1) × 25, en fazla 200 (kombo 9'da tavan)
 * Yanlış / süre dolma: 0 puan, kombo sıfırlanır — NEGATİF PUAN YOK
 * Kusursuz tur       : 10/10 ise +250
 *
 * NEDEN HIZ BONUSU YOK: KPSS soruları okuma ağırlıklıdır. Hızı puana
 * çevirmek, uzun Türkçe/Tarih sorularını sistematik olarak cezalandırır ve
 * öğrenciyi okumadan şıkka atlamaya iter — yani oyunun öğrenme amacını
 * bozar. Süre yalnızca bir SINIRDIR (bkz. `timeLimitFor`), çarpan değil.
 *
 * NEDEN NEGATİF PUAN YOK: tur 10 soruluk ve kısadır; negatif puan erken bir
 * yanlıştan sonra turu anlamsızlaştırır. Yanlışın bedeli zaten en pahalı
 * şeydir: komboyu kaybetmek.
 *
 * Bu fonksiyonlar İSTEMCİ ile SUNUCU arasında PAYLAŞILIR. Bugün skor kalıcı
 * değildir; kalıcı olduğunda sunucu, `runId` tohumundan turu yeniden kurup
 * bu AYNI fonksiyonlarla puanı kendisi hesaplar — istemcinin gönderdiği
 * sayıya asla güvenmez (bkz. `rng.ts`, `actions.ts`).
 */

export const BASE_POINTS = 100;
export const COMBO_STEP = 25;
export const MAX_COMBO_BONUS = 200;
export const PERFECT_RUN_BONUS = 250;

/** `combo` = bu doğru cevapla ulaşılan ardışık doğru sayısı (1'den başlar). */
export function comboBonus(combo: number): number {
  if (combo <= 1) return 0;
  return Math.min(MAX_COMBO_BONUS, (combo - 1) * COMBO_STEP);
}

export function pointsForCorrect(combo: number): number {
  return BASE_POINTS + comboBonus(combo);
}

/** Kombonun kutlama eşiği — 5'ten itibaren "seri" sayılır. */
export const COMBO_CELEBRATION_THRESHOLD = 5;

export type RunSummary = {
  correctCount: number;
  wrongCount: number;
  /** 0–100 arası tam sayı. */
  accuracy: number;
  bestCombo: number;
  basePoints: number;
  comboPoints: number;
  perfectBonus: number;
  totalScore: number;
  isPerfect: boolean;
};

export function summarizeRun(answers: readonly AnswerRecord[], itemCount: number): RunSummary {
  const correctCount = answers.filter((answer) => answer.isCorrect).length;
  const wrongCount = answers.length - correctCount;
  const bestCombo = answers.reduce((best, answer) => Math.max(best, answer.comboAfter), 0);

  const basePoints = correctCount * BASE_POINTS;
  const comboPoints = answers.reduce(
    (total, answer) => total + (answer.isCorrect ? comboBonus(answer.comboAfter) : 0),
    0,
  );

  const isPerfect = itemCount > 0 && correctCount === itemCount && answers.length === itemCount;
  const perfectBonus = isPerfect ? PERFECT_RUN_BONUS : 0;

  return {
    correctCount,
    wrongCount,
    accuracy: answers.length === 0 ? 0 : Math.round((correctCount / answers.length) * 100),
    bestCombo,
    basePoints,
    comboPoints,
    perfectBonus,
    totalScore: basePoints + comboPoints + perfectBonus,
    isPerfect,
  };
}
