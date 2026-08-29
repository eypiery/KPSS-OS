import { describe, expect, it } from "vitest";
import {
  STORY_MOTION_THEMES,
  calculateSceneWeight,
  calculateStoryPosition,
  getRevealDelay,
  interpolateStoryTheme,
} from "./mat01-motion";

describe("MAT-01 scroll atmosferi", () => {
  it("okuma çizgisini bölüm merkezleri arasında yumuşak bir konuma dönüştürür", () => {
    expect(calculateStoryPosition([100, 500, 900], 50)).toBe(0);
    expect(calculateStoryPosition([100, 500, 900], 300)).toBeCloseTo(0.5);
    expect(calculateStoryPosition([100, 500, 900], 700)).toBeCloseTo(1.5);
    expect(calculateStoryPosition([100, 500, 900], 950)).toBe(2);
  });

  it("geçiş sırasında yalnızca komşu iki sahneyi görünür tutar", () => {
    const weights = STORY_MOTION_THEMES.map((_, index) => calculateSceneWeight(index, 2.25));

    expect(weights).toEqual([0, 0, 0.75, 0.25, 0, 0]);
    expect(weights.reduce((total, weight) => total + weight, 0)).toBe(1);
  });

  it("tema değerlerini iki bölüm arasında kanal bazında harmanlar", () => {
    const from = STORY_MOTION_THEMES[0];
    const to = STORY_MOTION_THEMES[1];
    const theme = interpolateStoryTheme(0.5);

    expect(theme.background).toEqual(from.background.map((value, index) => Math.round((value + to.background[index]) / 2)));
    expect(theme.accent).toEqual(from.accent.map((value, index) => Math.round((value + to.accent[index]) / 2)));
    expect(theme.gridOpacity).toBeCloseTo((from.gridOpacity + to.gridOpacity) / 2);
  });

  it("geçiş konumunu tema sınırları içinde tutar", () => {
    expect(interpolateStoryTheme(-4)).toEqual(STORY_MOTION_THEMES[0]);
    expect(interpolateStoryTheme(99)).toEqual(STORY_MOTION_THEMES.at(-1));
  });

  it("metin reveal gecikmesini kısa tutar ve uzun listelerde sınırlar", () => {
    expect(getRevealDelay(0)).toBe("0ms");
    expect(getRevealDelay(3)).toBe("210ms");
    expect(getRevealDelay(20)).toBe("420ms");
    expect(getRevealDelay(-2)).toBe("0ms");
  });
});
