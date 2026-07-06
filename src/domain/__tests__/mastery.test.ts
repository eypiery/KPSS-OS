import { describe, expect, it } from "vitest";
import { calculateMasteryScore } from "../mastery";

/**
 * Bölüm 3.3 (S2-A birim testleri): normalize deneme bileşeni (40'ta 4 yanlış
 * ≠ 4'te 4 yanlış) + eksik-veri ağırlık yeniden dağıtımı (deneme verisi
 * yokken 100 varsayılmaz).
 */
function normPerf(correct: number, wrong: number): number {
  return (100 * correct) / (correct + wrong);
}

describe("calculateMasteryScore — ağırlık yeniden dağıtımı", () => {
  it("deneme verisi varsa varsayılan ağırlıkları kullanır (ws=0.5, wr=0.3, wd=0.2)", () => {
    const result = calculateMasteryScore({
      last50AccuracyPct: 80,
      srLevelScore: 60,
      examNormPerf: 70,
    });
    expect(result.components.weights).toEqual({ ws: 0.5, wr: 0.3, wd: 0.2 });
    expect(result.score).toBe(Math.round(0.5 * 80 + 0.3 * 60 + 0.2 * 70));
  });

  it("deneme verisi yoksa (null) ağırlık ws/wr'ye yeniden dağıtılır, wd=0", () => {
    const result = calculateMasteryScore({
      last50AccuracyPct: 80,
      srLevelScore: 60,
      examNormPerf: null,
    });
    expect(result.components.weights).toEqual({ ws: 0.625, wr: 0.375, wd: 0 });
    expect(result.components.exam).toBeNull();
    expect(result.score).toBe(Math.round(0.625 * 80 + 0.375 * 60));
  });

  it("veri-yokluğu asla 100 (mükemmel) varsaymaz — eksik veri düşük skor üretebilir", () => {
    const result = calculateMasteryScore({
      last50AccuracyPct: 0,
      srLevelScore: 0,
      examNormPerf: null,
    });
    expect(result.score).toBe(0);
  });
});

describe("calculateMasteryScore — deneme bileşeni normalizasyonu (RT2-11)", () => {
  it("40 sorudan 4 yanlış (güçlü, %90) ile 4 sorudan 4 yanlış (çökmüş, %0) farklı skor üretir", () => {
    const strong = calculateMasteryScore({
      last50AccuracyPct: 50,
      srLevelScore: 50,
      examNormPerf: normPerf(36, 4), // 40 soru, 4 yanlış
    });
    const collapsed = calculateMasteryScore({
      last50AccuracyPct: 50,
      srLevelScore: 50,
      examNormPerf: normPerf(0, 4), // 4 soru, 4 yanlış
    });

    expect(strong.components.exam).toBeCloseTo(90, 5);
    expect(collapsed.components.exam).toBeCloseTo(0, 5);
    expect(strong.score).toBeGreaterThan(collapsed.score);
  });
});
