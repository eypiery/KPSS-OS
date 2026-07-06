import { describe, expect, it } from "vitest";
import { srStepToLevelScore, transitionSrItem, type SrStep } from "../sr";

/**
 * Bölüm 6.7/3.3 (S2-A birim testleri): sabit merdiven 1/3/7/14/30 — tüm
 * sonuç × adım kombinasyonları + adım-30'da "kalici" geçişi.
 */
const STEPS: SrStep[] = [1, 3, 7, 14, 30];
const today = "2026-08-10";

describe("transitionSrItem — unuttum", () => {
  it.each(STEPS)("adım %i'den 1'e sıfırlar, +1 gün, lapse+1", (step) => {
    const result = transitionSrItem({ currentStep: step, today, result: "unuttum" });
    expect(result).toEqual({
      stepAfter: 1,
      nextReviewDate: "2026-08-11",
      statusAfter: "aktif",
      lapseCountDelta: 1,
    });
  });
});

describe("transitionSrItem — kismen", () => {
  it.each(STEPS)("adım %i'de aynı kalır, +2 gün, lapse sabit", (step) => {
    const result = transitionSrItem({ currentStep: step, today, result: "kismen" });
    expect(result).toEqual({
      stepAfter: step,
      nextReviewDate: "2026-08-12",
      statusAfter: "aktif",
      lapseCountDelta: 0,
    });
  });
});

describe("transitionSrItem — hatirladim", () => {
  it("adım 1 → 3 (+3 gün)", () => {
    expect(transitionSrItem({ currentStep: 1, today, result: "hatirladim" })).toEqual({
      stepAfter: 3,
      nextReviewDate: "2026-08-13",
      statusAfter: "aktif",
      lapseCountDelta: 0,
    });
  });

  it("adım 3 → 7 (+7 gün)", () => {
    expect(transitionSrItem({ currentStep: 3, today, result: "hatirladim" })).toEqual({
      stepAfter: 7,
      nextReviewDate: "2026-08-17",
      statusAfter: "aktif",
      lapseCountDelta: 0,
    });
  });

  it("adım 7 → 14 (+14 gün)", () => {
    expect(transitionSrItem({ currentStep: 7, today, result: "hatirladim" })).toEqual({
      stepAfter: 14,
      nextReviewDate: "2026-08-24",
      statusAfter: "aktif",
      lapseCountDelta: 0,
    });
  });

  it("adım 14 → 30 (+30 gün)", () => {
    expect(transitionSrItem({ currentStep: 14, today, result: "hatirladim" })).toEqual({
      stepAfter: 30,
      nextReviewDate: "2026-09-09",
      statusAfter: "aktif",
      lapseCountDelta: 0,
    });
  });

  it("adım 30'da 'kalici' olur (next_review_date artık okunmaz, kuyruktan status='aktif' filtresiyle çıkar)", () => {
    expect(transitionSrItem({ currentStep: 30, today, result: "hatirladim" })).toEqual({
      stepAfter: 30,
      nextReviewDate: today,
      statusAfter: "kalici",
      lapseCountDelta: 0,
    });
  });
});

describe("srStepToLevelScore — Bölüm 3.3 eşlemesi", () => {
  it.each([
    [1, 20],
    [3, 40],
    [7, 60],
    [14, 80],
    [30, 100],
  ] as const)("adım %i → %i puan (aktif)", (step, expected) => {
    expect(srStepToLevelScore(step, "aktif")).toBe(expected);
  });

  it("'kalici' durumu adımdan bağımsız 100 puan verir", () => {
    expect(srStepToLevelScore(30, "kalici")).toBe(100);
  });
});
