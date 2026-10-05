// Office floor plan in logical pixels (320×180). The renderer scales it to fit; every sprite is drawn on this grid.
// Stations are where a character goes for its current role (shared/office.ts decides the station).
//
//   ┌──────────────────────── wall: title · windows · clock · status sign · alarm lamp ───────────────────────┐
//   │ PLAN (board)   │            DEV FLOOR             │ QA BENCH   │ REVIEW (shelves, table) │
//   │                │   desk    desk    desk           │            │                         │
//   ├────────────────┤  claude  gemini  codex           ├────────────┼─────────────────────────┤
//   │ BREAK (coffee) │   (idle lanes)            rack   │ SPEC       │ LEAD DESK               │
//   └────────────────┴──────────────────────────────────┴────────────┴─────────────────────────┘
import type { ProviderId } from "../../shared/events";
import { idleSpot, type Station } from "../../shared/office";

export const W = 320;
export const H = 180;
export const WALL_H = 16;

export interface Point {
  x: number;
  y: number;
}

export const PROVIDER_ORDER: ProviderId[] = ["claude", "gemini", "codex"];

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export const ROOMS = {
  plan: { x: 0, y: 18, w: 74, h: 80, label: "PLAN" },
  lounge: { x: 0, y: 100, w: 74, h: 80, label: "BREAK" },
  dev: { x: 76, y: 18, w: 130, h: 162, label: "DEV FLOOR" },
  qa: { x: 208, y: 18, w: 54, h: 80, label: "QA BENCH" },
  spec: { x: 208, y: 100, w: 54, h: 80, label: "SPEC" },
  review: { x: 264, y: 18, w: 56, h: 94, label: "REVIEW" },
  lead: { x: 264, y: 114, w: 56, h: 66, label: "LEAD DESK" },
} as const satisfies Record<string, Room>;

/** Desk of each provider (top-left of the desk top). */
export const DESKS: Record<ProviderId, Point> = {
  claude: { x: 82, y: 42 },
  gemini: { x: 124, y: 42 },
  codex: { x: 166, y: 42 },
};
export const DESK_W = 34;

/** Where a provider sits at its own desk (feet), facing the monitor. */
export function seatOf(p: ProviderId): Point {
  const d = DESKS[p];
  return { x: d.x + DESK_W / 2, y: d.y + 30 };
}

export const SHARED_SPOTS: Record<Exclude<Station, "desk" | "floor" | "here">, Point[]> = {
  board: [{ x: 14, y: 80 }, { x: 37, y: 82 }, { x: 60, y: 80 }],
  qa: [{ x: 216, y: 76 }, { x: 235, y: 78 }, { x: 254, y: 76 }],
  review: [{ x: 274, y: 92 }, { x: 292, y: 94 }, { x: 310, y: 92 }],
  // every spot keeps feet ≤ y 160 so the name plate under it stays inside the 180 px plan
  spec: [{ x: 218, y: 158 }, { x: 236, y: 160 }, { x: 254, y: 158 }],
  lead: [{ x: 292, y: 154 }, { x: 277, y: 156 }, { x: 307, y: 156 }],
  lounge: [{ x: 12, y: 158 }, { x: 37, y: 160 }, { x: 62, y: 158 }],
};

/**
 * Idle strolls stay in each provider's own lane in front of its desk, so idle name tags never stack.
 * Lanes are ±9 px around the seat, seats are 42 px apart → ≥ 24 px between any two lanes.
 */
const FLOOR_LANES: Record<ProviderId, Point[]> = {
  claude: [{ x: 91, y: 128 }, { x: 107, y: 146 }, { x: 99, y: 120 }],
  gemini: [{ x: 133, y: 124 }, { x: 149, y: 142 }, { x: 141, y: 150 }],
  codex: [{ x: 175, y: 130 }, { x: 186, y: 146 }, { x: 181, y: 118 }],
};

/** Smallest horizontal gap between two idle positions of different providers, in logical pixels. */
export const MIN_LANE_GAP = 24;

export const COFFEE: Point = { x: 48, y: 112 };
export const RACK: Point = { x: 194, y: 148 };
export const BOARD = { x: 6, y: 26, w: 62, h: 30 };

/**
 * Where a character should stand for a station. `t` (ms) only drives the idle schedule (desk → stroll → break),
 * which is deterministic and purely visual. `here` keeps the current position.
 */
export function targetFor(p: ProviderId, station: Station, t: number, current?: Point): Point {
  const i = PROVIDER_ORDER.indexOf(p);
  if (station === "here") return current ?? seatOf(p);
  if (station === "desk") return seatOf(p);
  if (station === "floor") {
    const spot = idleSpot(p, t);
    if (spot === "desk") return seatOf(p);
    if (spot === "lounge") return SHARED_SPOTS.lounge[i]!;
    const lane = FLOOR_LANES[p];
    return lane[Math.floor(t / 4000 + i) % lane.length]!;
  }
  return SHARED_SPOTS[station][i]!;
}

export type RoomKey = keyof typeof ROOMS;

/** Which room a point is in (the dev floor is the hub everything else opens onto). */
export function roomOf(pt: Point): RoomKey {
  for (const key of ["plan", "lounge", "qa", "spec", "review", "lead"] as const) {
    const r = ROOMS[key];
    if (pt.x >= r.x && pt.x < r.x + r.w && pt.y >= r.y && pt.y < r.y + r.h) return key;
  }
  return "dev";
}

/**
 * Doorways: from inside each room to the dev floor hub, through the gaps the static layer leaves in the partitions
 * (draw.ts › drawStatic). Workers walk these instead of through walls.
 */
export const DOORS: Record<RoomKey, Point[]> = {
  dev: [],
  plan: [{ x: 64, y: 88 }, { x: 84, y: 88 }],
  lounge: [{ x: 64, y: 124 }, { x: 84, y: 124 }],
  qa: [{ x: 214, y: 92 }, { x: 198, y: 92 }],
  spec: [{ x: 235, y: 106 }, { x: 235, y: 92 }, { x: 214, y: 92 }, { x: 198, y: 92 }],
  review: [{ x: 272, y: 92 }, { x: 254, y: 92 }, { x: 214, y: 92 }, { x: 198, y: 92 }],
  lead: [{ x: 308, y: 122 }, { x: 308, y: 104 }, { x: 272, y: 92 }, { x: 254, y: 92 }, { x: 214, y: 92 }, { x: 198, y: 92 }],
};

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/** Waypoints from `from` to `to` (ending with `to`) that only cross partitions at their doorways. */
export function routeBetween(from: Point, to: Point): Point[] {
  const a = roomOf(from);
  const b = roomOf(to);
  if (a === b) return [to];
  const out = DOORS[a];
  const inn = [...DOORS[b]].reverse();
  // leave through our doorways until we reach one the target's route shares, then follow the target's route in
  for (let i = 0; i < out.length; i++) {
    const j = inn.findIndex((p) => same(p, out[i]!));
    if (j !== -1) return [...out.slice(0, i), ...inn.slice(j), to];
  }
  return [...out, ...inn, to];
}

/** Whether a point is a provider's own desk seat (sitting poses there). */
export function atSeat(p: ProviderId, at: Point): boolean {
  const s = seatOf(p);
  return Math.abs(at.x - s.x) < 0.5 && Math.abs(at.y - s.y) < 0.5;
}

/** Step `from` toward `to` at `speed` px/s; y first while leaving a desk row, then x, so walking reads as pixel-art movement. */
export function stepToward(from: Point, to: Point, dtMs: number, speed = 64): { pos: Point; moving: boolean; facing: -1 | 1 } {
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

/** Character hit box (sprite + name plate under the feet). */
export function hitTest(points: Record<ProviderId, Point>, x: number, y: number): ProviderId | null {
  let best: ProviderId | null = null;
  let bestD = Infinity;
  for (const p of PROVIDER_ORDER) {
    const c = points[p];
    if (x >= c.x - 10 && x <= c.x + 10 && y >= c.y - 32 && y <= c.y + 16) {
      const d = Math.abs(x - c.x) + Math.abs(y - (c.y - 12));
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  return best;
}
