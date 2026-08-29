export type StoryScene = "sets" | "parity" | "prime" | "coprime" | "sequences" | "factorial";

type RgbTuple = readonly [number, number, number];

export type StoryMotionTheme = {
  scene: StoryScene;
  background: RgbTuple;
  panel: RgbTuple;
  glow: RgbTuple;
  accent: RgbTuple;
  gridOpacity: number;
};

export const STORY_MOTION_THEMES: readonly StoryMotionTheme[] = [
  { scene: "sets", background: [14, 27, 27], panel: [22, 39, 36], glow: [43, 123, 124], accent: [111, 197, 188], gridOpacity: 0.075 },
  { scene: "parity", background: [20, 27, 36], panel: [28, 39, 51], glow: [53, 108, 141], accent: [120, 184, 208], gridOpacity: 0.06 },
  { scene: "prime", background: [30, 26, 22], panel: [43, 35, 27], glow: [174, 112, 44], accent: [230, 171, 76], gridOpacity: 0.04 },
  { scene: "coprime", background: [19, 31, 28], panel: [27, 44, 38], glow: [49, 128, 100], accent: [121, 197, 162], gridOpacity: 0.07 },
  { scene: "sequences", background: [16, 28, 33], panel: [22, 39, 46], glow: [47, 121, 147], accent: [104, 183, 205], gridOpacity: 0.085 },
  { scene: "factorial", background: [35, 24, 20], panel: [48, 34, 28], glow: [177, 94, 52], accent: [229, 151, 91], gridOpacity: 0.035 },
] as const;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function mixChannel(from: number, to: number, amount: number) {
  return Math.round(from + (to - from) * amount);
}

function mixRgb(from: RgbTuple, to: RgbTuple, amount: number): RgbTuple {
  return [
    mixChannel(from[0], to[0], amount),
    mixChannel(from[1], to[1], amount),
    mixChannel(from[2], to[2], amount),
  ];
}

export function calculateStoryPosition(stepTops: readonly number[], readingLine: number) {
  if (stepTops.length < 2 || readingLine <= (stepTops[0] ?? readingLine)) return 0;

  const lastIndex = stepTops.length - 1;
  if (readingLine >= (stepTops[lastIndex] ?? readingLine)) return lastIndex;

  for (let index = 0; index < lastIndex; index += 1) {
    const currentTop = stepTops[index];
    const nextTop = stepTops[index + 1];
    if (currentTop === undefined || nextTop === undefined || readingLine > nextTop) continue;

    const interval = Math.max(1, nextTop - currentTop);
    return index + clamp((readingLine - currentTop) / interval, 0, 1);
  }

  return lastIndex;
}

export function calculateSceneWeight(sceneIndex: number, storyPosition: number) {
  return clamp(1 - Math.abs(sceneIndex - storyPosition), 0, 1);
}

export function getRevealDelay(order: number) {
  const safeOrder = clamp(Math.round(order), 0, 6);
  return `${safeOrder * 70}ms`;
}

export function interpolateStoryTheme(storyPosition: number): StoryMotionTheme {
  const lastIndex = STORY_MOTION_THEMES.length - 1;
  const clampedPosition = clamp(storyPosition, 0, lastIndex);
  const fromIndex = Math.floor(clampedPosition);
  const toIndex = Math.min(lastIndex, fromIndex + 1);
  const amount = clampedPosition - fromIndex;
  const from = STORY_MOTION_THEMES[fromIndex] ?? STORY_MOTION_THEMES[0];
  const to = STORY_MOTION_THEMES[toIndex] ?? from;

  if (amount === 0) return from;

  return {
    scene: amount < 0.5 ? from.scene : to.scene,
    background: mixRgb(from.background, to.background, amount),
    panel: mixRgb(from.panel, to.panel, amount),
    glow: mixRgb(from.glow, to.glow, amount),
    accent: mixRgb(from.accent, to.accent, amount),
    gridOpacity: from.gridOpacity + (to.gridOpacity - from.gridOpacity) * amount,
  };
}
