// Office floor plan in logical pixels (320×180). The renderer scales it by an integer factor so every pixel stays
// square. Stations are the places a character walks to for a given visual state.
import type { ProviderId } from "../../shared/events";
import type { Station } from "../../shared/office";

export const W = 320;
export const H = 180;

export interface Point {
  x: number;
  y: number;
}

export const PROVIDER_ORDER: ProviderId[] = ["claude", "gemini", "codex"];

/** Desk of each provider (top-left of the desk sprite). */
export const DESKS: Record<ProviderId, Point> = {
  claude: { x: 100, y: 74 },
  gemini: { x: 145, y: 74 },
  codex: { x: 190, y: 74 },
};

export const ROOMS = {
  plan: { x: 0, y: 22, w: 86, h: 88, label: "PLAN" },
  qa: { x: 238, y: 22, w: 82, h: 52, label: "QA BENCH" },
  review: { x: 238, y: 76, w: 82, h: 56, label: "REVIEW" },
  spec: { x: 238, y: 134, w: 82, h: 46, label: "SPEC" },
  lounge: { x: 0, y: 112, w: 86, h: 68, label: "BREAK" },
} as const;

const SHARED_SPOTS: Record<Exclude<Station, "desk" | "floor">, Point[]> = {
  board: [{ x: 22, y: 76 }, { x: 42, y: 78 }, { x: 62, y: 76 }],
  qa: [{ x: 254, y: 66 }, { x: 276, y: 66 }, { x: 298, y: 66 }],
  review: [{ x: 256, y: 124 }, { x: 274, y: 126 }, { x: 292, y: 124 }],
  spec: [{ x: 256, y: 165 }, { x: 296, y: 165 }, { x: 276, y: 167 }],
  lounge: [{ x: 30, y: 164 }, { x: 50, y: 165 }, { x: 70, y: 164 }],
};

/**
 * Floor points an idle character strolls between (deterministic schedule; purely visual). Each provider keeps to its
 * own lane in front of its desk, so idle characters never stop on top of each other and their name tags stay legible.
 */
const FLOOR_LANES: Record<ProviderId, Point[]> = {
  claude: [{ x: 104, y: 150 }, { x: 126, y: 160 }, { x: 114, y: 142 }],
  gemini: [{ x: 152, y: 146 }, { x: 172, y: 158 }, { x: 160, y: 164 }],
  codex: [{ x: 198, y: 150 }, { x: 222, y: 156 }, { x: 208, y: 142 }],
};

/** Smallest horizontal gap between two lanes, in logical pixels (a name tag is ~17 px wide). */
export const MIN_LANE_GAP = 24;

export const COFFEE: Point = { x: 54, y: 118 };
export const RACK: Point = { x: 224, y: 26 };

export function seatOf(p: ProviderId): Point {
  const d = DESKS[p];
  return { x: d.x + 16, y: d.y + 30 };
}

/** Where a character should stand for a station. `t` (ms) only drives the idle stroll. */
export function targetFor(p: ProviderId, station: Station, t: number): Point {
  const i = PROVIDER_ORDER.indexOf(p);
  if (station === "desk") return seatOf(p);
  if (station === "floor") {
    const lane = FLOOR_LANES[p];
    return lane[(Math.floor(t / 7000) + i) % lane.length]!;
  }
  return SHARED_SPOTS[station][i]!;
}

/** Step `from` toward `to` at `speed` px/s; axis-aligned (x first, then y) so walking reads as pixel-art movement. */
export function stepToward(from: Point, to: Point, dtMs: number, speed = 72): { pos: Point; moving: boolean; facing: -1 | 1 } {
  let budget = (speed * dtMs) / 1000;
  const pos = { ...from };
  let facing: -1 | 1 = to.x < from.x ? -1 : 1;
  const dx = to.x - pos.x;
  if (Math.abs(dx) > 0.01) {
    const m = Math.min(Math.abs(dx), budget);
    pos.x += Math.sign(dx) * m;
    budget -= m;
  }
  const dy = to.y - pos.y;
  if (budget > 0 && Math.abs(dy) > 0.01) pos.y += Math.sign(dy) * Math.min(Math.abs(dy), budget);
  const moving = Math.abs(to.x - pos.x) > 0.01 || Math.abs(to.y - pos.y) > 0.01;
  if (!moving) facing = 1;
  return { pos, moving, facing };
}

export function hitTest(points: Record<ProviderId, Point>, x: number, y: number): ProviderId | null {
  for (const p of PROVIDER_ORDER) {
    const c = points[p];
    if (x >= c.x - 8 && x <= c.x + 8 && y >= c.y - 24 && y <= c.y + 2) return p;
  }
  return null;
}
