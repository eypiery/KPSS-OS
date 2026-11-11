/**
 * @fileoverview W4-P — tile-by-tile comparison of the dashboard fan-out against the LearnerHome read model
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-P"; MIGRATION_ROADMAP §M14 step 2).
 *
 * Both sides are compared in the dashboard's shape: the read-model value goes through the ONE adapter
 * (`readModelTile`, which also renders the at-risk label from `topicId`). The four INTENTIONAL differences proven by the
 * W4-O equivalence test (`src/test/w4o-learner-home-equivalence.test.ts`) are the allowlist — classified `allowed`,
 * never `mismatch`, and only within their exact bounds:
 *  1. `reviewQueueCount` — the fan-out counts an overdue item twice: allowed when `readModel < fanOut <= 2 * readModel`
 *     (the extra is the overdue subset, at most every due item).
 *  2. `atRiskTopics` — the label is rendered by the BFF from `topicId`; the rendered label must then be equal (no allowance
 *     beyond the rendering itself).
 *  3. `examTrend` — the read model rounds each net to 2 decimals: allowed when the fan-out net rounded to 2 decimals equals
 *     the read-model net.
 *  4. `streak` — the fan-out is `null` only on its error path: allowed when the fan-out is `null` and the read model a number.
 *
 * A tile whose FAN-OUT side could not read its owner (an owner outage, a timeout, the fan-out's catch path — reported by
 * the fan-out as `unavailable`) is not compared: its outcome is `fanOutUnavailable`, never `mismatch` or `allowed`, so an
 * owner outage never inflates the read model's mismatch counters (the mirror of the read model's own `unavailable`).
 *
 * Log events carry the tile name, a field path made of schema names (`todayTasks[].status`) and a mismatch class ONLY —
 * never a user id, a task or insight title, a count, a date or any other business value. A per-tile, in-process counter
 * records every compared load for the rollout decision (`getLearnerHomeCompareCounters`).
 */

import "server-only";

import { LEARNER_HOME_TILE_NAMES, type LearnerHomeResponse, type LearnerHomeTileName } from "@kpss/contracts";
import { readModelTile, type DashboardTileValues } from "./dashboard-tiles";

/** How a compared field differs. */
export type LearnerHomeMismatchClass =
  /** one side is `null`, the other is not */
  | "presence"
  /** the lists have different lengths */
  | "length"
  /** same length, different ids */
  | "membership"
  /** same ids, different order */
  | "order"
  /** a scalar field differs */
  | "value";

/** The documented, intentional differences (the allowlist). */
export type LearnerHomeAllowance =
  | "review_queue_overdue_double_count"
  | "exam_net_two_decimals"
  | "streak_fan_out_error_path";

export interface LearnerHomeFieldMismatch {
  readonly field: string;
  readonly class: LearnerHomeMismatchClass;
}

export type LearnerHomeTileComparison =
  | { readonly tile: LearnerHomeTileName; readonly outcome: "match" }
  | { readonly tile: LearnerHomeTileName; readonly outcome: "allowed"; readonly allowances: readonly LearnerHomeAllowance[] }
  | { readonly tile: LearnerHomeTileName; readonly outcome: "mismatch"; readonly mismatches: readonly LearnerHomeFieldMismatch[] }
  | { readonly tile: LearnerHomeTileName; readonly outcome: "warming" }
  | { readonly tile: LearnerHomeTileName; readonly outcome: "unavailable" }
  /** The fan-out side failed to read this tile's owner data: nothing to compare against (never a read-model defect). */
  | { readonly tile: LearnerHomeTileName; readonly outcome: "fanOutUnavailable" };

/**
 * The fan-out side of one compared load: the nine dashboard values plus the tiles whose owner read FAILED (their values
 * are the fan-out's empty fallbacks, not data). Absent = every owner read succeeded.
 */
export type LearnerHomeFanOutTiles = DashboardTileValues & { readonly unavailable?: ReadonlySet<LearnerHomeTileName> };

// ---------------------------------------------------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------------------------------------------------

type Collector = { mismatches: LearnerHomeFieldMismatch[]; allowances: LearnerHomeAllowance[] };

function addMismatch(c: Collector, field: string, cls: LearnerHomeMismatchClass): void {
  if (!c.mismatches.some((m) => m.field === field && m.class === cls)) c.mismatches.push({ field, class: cls });
}

function addAllowance(c: Collector, allowance: LearnerHomeAllowance): void {
  if (!c.allowances.includes(allowance)) c.allowances.push(allowance);
}

type Scalar = string | number | boolean | null;

/** Compares two records field by field (the fields of `keys`). */
function compareRecord<T>(c: Collector, prefix: string, keys: readonly (keyof T & string)[], fan: T, read: T): void {
  for (const key of keys) {
    const a = fan[key] as Scalar;
    const b = read[key] as Scalar;
    if (a === b) continue;
    addMismatch(c, `${prefix}.${key}`, a === null || b === null ? "presence" : "value");
  }
}

/** Compares two id-keyed lists: length, then id membership / order, then every field of same-position items. */
function compareList<T extends { id: string }>(c: Collector, tile: string, keys: readonly (keyof T & string)[], fan: readonly T[], read: readonly T[]): void {
  if (fan.length !== read.length) {
    addMismatch(c, `${tile}[]`, "length");
    return;
  }
  const fanIds = fan.map((x) => x.id);
  const readIds = read.map((x) => x.id);
  if (fanIds.some((id, i) => id !== readIds[i])) {
    const sorted = (ids: string[]) => [...ids].sort().join(",");
    addMismatch(c, `${tile}[].id`, sorted(fanIds) === sorted(readIds) ? "order" : "membership");
    return;
  }
  fan.forEach((item, i) => compareRecord(c, `${tile}[]`, keys.filter((k) => k !== "id"), item, read[i]));
}

/** Presence first; both present → `then`. */
function compareNullable<T>(c: Collector, tile: string, fan: T | null, read: T | null, then: (fan: T, read: T) => void): void {
  if (fan === null && read === null) return;
  if (fan === null || read === null) {
    addMismatch(c, tile, "presence");
    return;
  }
  then(fan, read);
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** One exam net: equal → nothing; equal at 2 decimals → allowance 3; else a value mismatch. */
function compareNet(c: Collector, field: string, fan: number | null, read: number | null): void {
  if (fan === read) return;
  if (fan === null || read === null) {
    addMismatch(c, field, "presence");
    return;
  }
  if (round2(fan) === read) addAllowance(c, "exam_net_two_decimals");
  else addMismatch(c, field, "value");
}

type TileComparers = { readonly [K in LearnerHomeTileName]: (c: Collector, fan: DashboardTileValues[K], read: DashboardTileValues[K]) => void };

const COMPARERS: TileComparers = {
  todayTasks: (c, fan, read) => compareList(c, "todayTasks", ["id", "title", "type", "status"], fan, read),
  programStart: (c, fan, read) =>
    compareNullable(c, "programStart", fan, read, (a, b) => compareRecord(c, "programStart", ["startsInDays", "startDate"], a, b)),
  weekSummary: (c, fan, read) =>
    compareNullable(c, "weekSummary", fan, read, (a, b) =>
      compareRecord(c, "weekSummary", ["tasksCompleted", "tasksTotal", "tasksCarried", "questionsActual", "questionsTarget", "reviewsDone", "reviewsDue"], a, b),
    ),
  // Allowance 2 is the rendering itself (the adapter renders the label from topicId); the rendered label must match.
  atRiskTopics: (c, fan, read) => compareList(c, "atRiskTopics", ["id", "label"], fan, read),
  reviewQueueCount: (c, fan, read) => {
    if (fan === read) return;
    if (read < fan && fan <= 2 * read) addAllowance(c, "review_queue_overdue_double_count");
    else addMismatch(c, "reviewQueueCount", "value");
  },
  examTrend: (c, fan, read) =>
    compareNullable(c, "examTrend", fan, read, (a, b) => {
      compareNet(c, "examTrend.latestNet", a.latestNet, b.latestNet);
      compareNet(c, "examTrend.previousNet", a.previousNet, b.previousNet);
    }),
  activeInsight: (c, fan, read) =>
    compareNullable(c, "activeInsight", fan, read, (a, b) => compareRecord(c, "activeInsight", ["id", "title", "body", "severity"], a, b)),
  disciplineScore: (c, fan, read) => {
    if (fan === read) return;
    addMismatch(c, "disciplineScore", fan === null || read === null ? "presence" : "value");
  },
  streak: (c, fan, read) => {
    if (fan === read) return;
    if (fan === null && read !== null) addAllowance(c, "streak_fan_out_error_path");
    else addMismatch(c, "streak", fan === null || read === null ? "presence" : "value");
  },
};

/** Compares one tile; `fanOutUnavailable` = the fan-out could not read this tile's owner data. */
export function compareLearnerHomeTile<K extends LearnerHomeTileName>(
  name: K,
  fanOut: DashboardTileValues[K],
  home: LearnerHomeResponse | null,
  fanOutUnavailable = false,
): LearnerHomeTileComparison {
  const read = readModelTile(home, name);
  // W4-R: a tile BEHIND the session's causal highwater is still catching up — counted like `warming`, never a mismatch.
  if (read.kind === "gap") return read.reason === "unavailable" ? { tile: name, outcome: "unavailable" } : { tile: name, outcome: "warming" };
  if (fanOutUnavailable) return { tile: name, outcome: "fanOutUnavailable" };
  const c: Collector = { mismatches: [], allowances: [] };
  const compare: (c: Collector, fan: DashboardTileValues[K], read: DashboardTileValues[K]) => void = COMPARERS[name];
  compare(c, fanOut, read.value);
  if (c.mismatches.length > 0) return { tile: name, outcome: "mismatch", mismatches: c.mismatches };
  if (c.allowances.length > 0) return { tile: name, outcome: "allowed", allowances: c.allowances };
  return { tile: name, outcome: "match" };
}

/** Compares every tile, in LEARNER_HOME_TILE_NAMES order (tiles in `fanOut.unavailable` are `fanOutUnavailable`). */
export function compareLearnerHome(fanOut: LearnerHomeFanOutTiles, home: LearnerHomeResponse | null): LearnerHomeTileComparison[] {
  return LEARNER_HOME_TILE_NAMES.map((name) => compareLearnerHomeTile(name, fanOut[name], home, fanOut.unavailable?.has(name) ?? false));
}

// ---------------------------------------------------------------------------------------------------------------------
// Counters (in-process, per tile)
// ---------------------------------------------------------------------------------------------------------------------

export interface LearnerHomeTileCounters {
  /** Compared loads that reached this tile (every outcome below sums to this). */
  samples: number;
  matches: number;
  allowed: number;
  mismatches: number;
  warming: number;
  unavailable: number;
  /** The fan-out side failed to read the owner (not compared, never counted as a mismatch). */
  fanOutUnavailable: number;
}

export interface LearnerHomeRunCounters {
  /** Comparisons started (sampled loads with an authenticated learner). */
  started: number;
  /** Comparisons that classified every tile. */
  completed: number;
  /** Comparisons skipped because the read model was computed for another calendar day than the fan-out. */
  skippedDayBoundary: number;
  /** Comparisons that threw (the page is never affected). */
  failed: number;
}

export interface LearnerHomeCompareCounters {
  tiles: Record<LearnerHomeTileName, LearnerHomeTileCounters>;
  runs: LearnerHomeRunCounters;
}

function emptyTileCounters(): LearnerHomeTileCounters {
  return { samples: 0, matches: 0, allowed: 0, mismatches: 0, warming: 0, unavailable: 0, fanOutUnavailable: 0 };
}

function emptyCounters(): LearnerHomeCompareCounters {
  const tiles = Object.fromEntries(LEARNER_HOME_TILE_NAMES.map((name) => [name, emptyTileCounters()])) as Record<LearnerHomeTileName, LearnerHomeTileCounters>;
  return { tiles, runs: { started: 0, completed: 0, skippedDayBoundary: 0, failed: 0 } };
}

let counters: LearnerHomeCompareCounters = emptyCounters();

/** A snapshot (copy) of the in-process counters. */
export function getLearnerHomeCompareCounters(): LearnerHomeCompareCounters {
  const tiles = Object.fromEntries(LEARNER_HOME_TILE_NAMES.map((name) => [name, { ...counters.tiles[name] }])) as Record<LearnerHomeTileName, LearnerHomeTileCounters>;
  return { tiles, runs: { ...counters.runs } };
}

/** Resets every counter (tests, or an operator starting a new observation window). */
export function resetLearnerHomeCompareCounters(): void {
  counters = emptyCounters();
}

export function recordLearnerHomeCompareRun(event: keyof LearnerHomeRunCounters): void {
  counters.runs[event] += 1;
}

const OUTCOME_COUNTER: { readonly [O in LearnerHomeTileComparison["outcome"]]: keyof LearnerHomeTileCounters } = {
  match: "matches",
  allowed: "allowed",
  mismatch: "mismatches",
  warming: "warming",
  unavailable: "unavailable",
  fanOutUnavailable: "fanOutUnavailable",
};

/** Adds one compared load's tile outcomes to the counters. */
export function recordLearnerHomeComparison(results: readonly LearnerHomeTileComparison[]): void {
  for (const r of results) {
    const tile = counters.tiles[r.tile];
    tile.samples += 1;
    tile[OUTCOME_COUNTER[r.outcome]] += 1;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Structured log events (tile + field + class only)
// ---------------------------------------------------------------------------------------------------------------------

export type LearnerHomeCompareLogEvent =
  | { readonly event: "learner_home.compare.mismatch"; readonly tile: LearnerHomeTileName; readonly field: string; readonly class: LearnerHomeMismatchClass }
  | { readonly event: "learner_home.compare.unavailable" }
  | { readonly event: "learner_home.compare.fan_out_unavailable"; readonly tile: LearnerHomeTileName }
  | { readonly event: "learner_home.compare.skipped"; readonly reason: "day_boundary" }
  | { readonly event: "learner_home.compare.failed" }
  | { readonly event: "learner_home.flags.invalid"; readonly flag: "LEARNER_HOME_COMPARE" | "LEARNER_HOME_TILES" };

export type LearnerHomeCompareLogSink = (event: LearnerHomeCompareLogEvent) => void;

/** The default sink: one JSON line on stderr (warn), with a fixed service tag and nothing else. */
export const consoleLearnerHomeCompareSink: LearnerHomeCompareLogSink = (event) => {
  console.warn(JSON.stringify({ level: "warn", service: "kpss-bff", ...event }));
};

/**
 * The log events of one compared load: one per field mismatch, one when the read model was unavailable, one per tile
 * whose fan-out owner read failed (tile name only — a distinct event, never `mismatch`).
 */
export function learnerHomeCompareLogEvents(results: readonly LearnerHomeTileComparison[]): LearnerHomeCompareLogEvent[] {
  const events: LearnerHomeCompareLogEvent[] = [];
  if (results.some((r) => r.outcome === "unavailable")) events.push({ event: "learner_home.compare.unavailable" });
  for (const r of results) if (r.outcome === "fanOutUnavailable") events.push({ event: "learner_home.compare.fan_out_unavailable", tile: r.tile });
  for (const r of results) {
    if (r.outcome !== "mismatch") continue;
    for (const m of r.mismatches) events.push({ event: "learner_home.compare.mismatch", tile: r.tile, field: m.field, class: m.class });
  }
  return events;
}
