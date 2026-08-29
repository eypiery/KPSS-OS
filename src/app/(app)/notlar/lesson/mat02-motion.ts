type RgbTuple = readonly [number, number, number];

export type Mat02ChapterTheme = {
  key: "definitions" | "decomposition" | "swap" | "limits";
  background: RgbTuple;
  surface: RgbTuple;
  accent: RgbTuple;
  glow: RgbTuple;
  gridOpacity: number;
};

export const MAT02_CHAPTER_THEMES: readonly Mat02ChapterTheme[] = [
  { key: "definitions", background: [17, 20, 21], surface: [26, 31, 32], accent: [211, 153, 94], glow: [126, 88, 53], gridOpacity: 0.08 },
  { key: "decomposition", background: [12, 24, 27], surface: [20, 36, 39], accent: [107, 184, 174], glow: [49, 116, 111], gridOpacity: 0.12 },
  { key: "swap", background: [25, 20, 23], surface: [39, 29, 34], accent: [220, 132, 111], glow: [135, 69, 63], gridOpacity: 0.07 },
  { key: "limits", background: [20, 22, 18], surface: [32, 35, 27], accent: [183, 181, 98], glow: [104, 105, 49], gridOpacity: 0.1 },
] as const;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function mixRgb(from: RgbTuple, to: RgbTuple, amount: number): RgbTuple {
  return from.map((value, index) => Math.round(value + ((to[index] ?? value) - value) * amount)) as unknown as RgbTuple;
}

export function calculateMat02ChapterPosition(stepTops: readonly number[], readingLine: number) {
  if (stepTops.length < 2 || readingLine <= (stepTops[0] ?? readingLine)) return 0;

  const lastIndex = stepTops.length - 1;
  if (readingLine >= (stepTops[lastIndex] ?? readingLine)) return lastIndex;

  for (let index = 0; index < lastIndex; index += 1) {
    const currentTop = stepTops[index];
    const nextTop = stepTops[index + 1];
    if (currentTop === undefined || nextTop === undefined || readingLine > nextTop) continue;

    return index + clamp((readingLine - currentTop) / Math.max(1, nextTop - currentTop), 0, 1);
  }

  return lastIndex;
}

export function interpolateMat02Theme(position: number): Mat02ChapterTheme {
  const lastIndex = MAT02_CHAPTER_THEMES.length - 1;
  const safePosition = clamp(position, 0, lastIndex);
  const fromIndex = Math.floor(safePosition);
  const toIndex = Math.min(lastIndex, fromIndex + 1);
  const amount = safePosition - fromIndex;
  const from = MAT02_CHAPTER_THEMES[fromIndex] ?? MAT02_CHAPTER_THEMES[0];
  const to = MAT02_CHAPTER_THEMES[toIndex] ?? from;

  if (amount === 0) return from;

  return {
    key: amount < 0.5 ? from.key : to.key,
    background: mixRgb(from.background, to.background, amount),
    surface: mixRgb(from.surface, to.surface, amount),
    accent: mixRgb(from.accent, to.accent, amount),
    glow: mixRgb(from.glow, to.glow, amount),
    gridOpacity: from.gridOpacity + (to.gridOpacity - from.gridOpacity) * amount,
  };
}
