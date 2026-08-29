import { describe, expect, it } from "vitest";
import {
  MAT02_CHAPTER_THEMES,
  calculateMat02ChapterPosition,
  interpolateMat02Theme,
} from "./mat02-motion";

describe("MAT-02 scroll motion", () => {
  it("okuma çizgisini komşu chapter konumları arasında hesaplar", () => {
    expect(calculateMat02ChapterPosition([100, 500, 900, 1300], 50)).toBe(0);
    expect(calculateMat02ChapterPosition([100, 500, 900, 1300], 300)).toBeCloseTo(0.5);
    expect(calculateMat02ChapterPosition([100, 500, 900, 1300], 1100)).toBeCloseTo(2.5);
    expect(calculateMat02ChapterPosition([100, 500, 900, 1300], 1500)).toBe(3);
  });

  it("chapter atmosferini hard-cut yerine kanal bazında harmanlar", () => {
    const theme = interpolateMat02Theme(1.5);
    const from = MAT02_CHAPTER_THEMES[1];
    const to = MAT02_CHAPTER_THEMES[2];

    expect(theme.background).toEqual(
      from.background.map((value, index) => Math.round((value + to.background[index]) / 2)),
    );
    expect(theme.accent).toEqual(
      from.accent.map((value, index) => Math.round((value + to.accent[index]) / 2)),
    );
    expect(theme.gridOpacity).toBeCloseTo((from.gridOpacity + to.gridOpacity) / 2);
  });

  it("tema konumunu ilk ve son chapter arasında sınırlar", () => {
    expect(interpolateMat02Theme(-10)).toEqual(MAT02_CHAPTER_THEMES[0]);
    expect(interpolateMat02Theme(40)).toEqual(MAT02_CHAPTER_THEMES.at(-1));
  });
});
