import { describe, expect, it } from "vitest";
import {
  BASE_POINTS,
  MAX_COMBO_BONUS,
  PERFECT_RUN_BONUS,
  comboBonus,
  pointsForCorrect,
  summarizeRun,
} from "./scoring";
import type { AnswerRecord } from "./types";

function answer(overrides: Partial<AnswerRecord> = {}): AnswerRecord {
  return {
    itemId: "x#1",
    selectedIndex: 0,
    isCorrect: true,
    points: BASE_POINTS,
    comboAfter: 1,
    elapsedMs: 1000,
    ...overrides,
  };
}

describe("comboBonus", () => {
  it("ilk doğruda bonus yoktur", () => {
    expect(comboBonus(0)).toBe(0);
    expect(comboBonus(1)).toBe(0);
  });

  it("her ardışık doğruda 25 puan artar", () => {
    expect(comboBonus(2)).toBe(25);
    expect(comboBonus(3)).toBe(50);
    expect(comboBonus(5)).toBe(100);
  });

  it("200 puanda tavan yapar", () => {
    expect(comboBonus(9)).toBe(MAX_COMBO_BONUS);
    expect(comboBonus(10)).toBe(MAX_COMBO_BONUS);
    expect(comboBonus(50)).toBe(MAX_COMBO_BONUS);
  });
});

describe("pointsForCorrect", () => {
  it("taban puan + kombo bonusudur", () => {
    expect(pointsForCorrect(1)).toBe(100);
    expect(pointsForCorrect(4)).toBe(175);
    expect(pointsForCorrect(9)).toBe(300);
  });
});

describe("summarizeRun", () => {
  it("boş turda sıfırlanır", () => {
    expect(summarizeRun([], 10)).toMatchObject({ totalScore: 0, accuracy: 0, isPerfect: false });
  });

  it("yanlış cevap puan getirmez ve negatif puana yol açmaz", () => {
    const summary = summarizeRun(
      [answer({ isCorrect: false, points: 0, comboAfter: 0, selectedIndex: 2 })],
      10,
    );
    expect(summary.totalScore).toBe(0);
    expect(summary.wrongCount).toBe(1);
    expect(summary.totalScore).toBeGreaterThanOrEqual(0);
  });

  it("süre dolması (cevapsız) yanlış sayılır", () => {
    const summary = summarizeRun(
      [answer({ isCorrect: false, points: 0, comboAfter: 0, selectedIndex: null })],
      10,
    );
    expect(summary.wrongCount).toBe(1);
    expect(summary.correctCount).toBe(0);
  });

  it("isabet oranını yüzde olarak verir", () => {
    const answers = [
      answer({ comboAfter: 1 }),
      answer({ isCorrect: false, points: 0, comboAfter: 0 }),
      answer({ comboAfter: 1 }),
      answer({ comboAfter: 2 }),
    ];
    expect(summarizeRun(answers, 4).accuracy).toBe(75);
  });

  it("en uzun komboyu bildirir", () => {
    const answers = [
      answer({ comboAfter: 1 }),
      answer({ comboAfter: 2 }),
      answer({ comboAfter: 3 }),
      answer({ isCorrect: false, points: 0, comboAfter: 0 }),
      answer({ comboAfter: 1 }),
    ];
    expect(summarizeRun(answers, 5).bestCombo).toBe(3);
  });

  it("kusursuz turda bonus verir ve toplamı doğru hesaplar", () => {
    const answers = Array.from({ length: 10 }, (_, i) => answer({ comboAfter: i + 1 }));
    const summary = summarizeRun(answers, 10);

    // 10 × 100 taban + (0+25+50+75+100+125+150+175+200+200) kombo + 250 kusursuz
    expect(summary.basePoints).toBe(1000);
    expect(summary.comboPoints).toBe(1100);
    expect(summary.perfectBonus).toBe(PERFECT_RUN_BONUS);
    expect(summary.totalScore).toBe(2350);
    expect(summary.isPerfect).toBe(true);
    expect(summary.accuracy).toBe(100);
  });

  it("tur tamamlanmadan kusursuz bonusu verilmez", () => {
    const answers = Array.from({ length: 5 }, (_, i) => answer({ comboAfter: i + 1 }));
    expect(summarizeRun(answers, 10).perfectBonus).toBe(0);
  });
});
