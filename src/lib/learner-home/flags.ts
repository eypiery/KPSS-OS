/**
 * @fileoverview W4-P / W4-Q / W4-S — the two LearnerHome rollout flags (docs/architecture/W4O_TO_W4T_READ_PATH.md;
 * MIGRATION_ROADMAP §M14 steps 2–5). Both are read from the environment on every call (no module-level caching), so a
 * configuration change needs no code change.
 *
 *   LEARNER_HOME_COMPARE   `off` | `sample:N` (N percent, 0–100, an optional trailing `%`) | `on`.
 *                          Unset or empty: `on` when NODE_ENV is `development`, otherwise `off` (production builds, tests).
 *                          An unparseable value is `off` (fail safe: comparison is never switched on by a typo).
 *   LEARNER_HOME_TILES     the tiles served from the read model.
 *                          UNSET (W4-S cutover default): all nine tiles; the fan-out survives only as the selective
 *                          per-tile fallback of W4-Q (read model unavailable / tile warming) and W4-R (source behind).
 *                          SET, even to the empty string: exactly the listed tiles (`todayTasks,streak`); every other tile
 *                          is the fan-out again. `LEARNER_HOME_TILES=` (empty) is the full rollback to the pre-cutover
 *                          fan-out. Names are matched case-insensitively against LEARNER_HOME_TILE_NAMES; unknown names are
 *                          ignored (and counted, so a typo is visible without echoing the configured value) — a list of
 *                          only unknown names therefore also serves no tile (fail safe towards the fan-out).
 */

import "server-only";

import { LEARNER_HOME_TILE_NAMES, type LearnerHomeTileName } from "@kpss/contracts";

export type LearnerHomeCompareMode =
  | { readonly kind: "off" }
  | { readonly kind: "on" }
  | { readonly kind: "sample"; readonly percent: number };

export interface LearnerHomeCompareFlag {
  readonly mode: LearnerHomeCompareMode;
  /** False when a configured value could not be parsed (the mode is then `off`). */
  readonly valid: boolean;
}

export interface LearnerHomeTilesFlag {
  /** The tiles served from the read model, in LEARNER_HOME_TILE_NAMES order. */
  readonly tiles: ReadonlySet<LearnerHomeTileName>;
  /** How many listed names matched no tile. */
  readonly unknownCount: number;
  /** True iff LEARNER_HOME_TILES was unset and the W4-S default (every tile) applies. */
  readonly defaulted: boolean;
}

export interface LearnerHomeFlags {
  readonly compare: LearnerHomeCompareFlag;
  readonly tiles: LearnerHomeTilesFlag;
}

export type LearnerHomeEnv = Readonly<Record<string, string | undefined>>;

const OFF: LearnerHomeCompareMode = Object.freeze({ kind: "off" as const });
const ON: LearnerHomeCompareMode = Object.freeze({ kind: "on" as const });
const SAMPLE_RE = /^sample:\s*(\d{1,3}(?:\.\d+)?)\s*%?$/;

/** Parses LEARNER_HOME_COMPARE; `nodeEnv` decides the default of an unset value. */
export function parseLearnerHomeCompare(raw: string | undefined, nodeEnv: string | undefined): LearnerHomeCompareFlag {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "") return { mode: nodeEnv === "development" ? ON : OFF, valid: true };
  if (value === "off") return { mode: OFF, valid: true };
  if (value === "on") return { mode: ON, valid: true };
  const sample = SAMPLE_RE.exec(value);
  if (sample) {
    const percent = Number(sample[1]);
    if (Number.isFinite(percent) && percent >= 0 && percent <= 100) {
      if (percent === 0) return { mode: OFF, valid: true };
      if (percent === 100) return { mode: ON, valid: true };
      return { mode: { kind: "sample", percent }, valid: true };
    }
  }
  return { mode: OFF, valid: false };
}

const TILE_BY_LOWER: ReadonlyMap<string, LearnerHomeTileName> = new Map(
  LEARNER_HOME_TILE_NAMES.map((name) => [name.toLowerCase(), name] as const),
);

/** W4-S: the default of an unset LEARNER_HOME_TILES — every tile, in LEARNER_HOME_TILE_NAMES order. */
export const LEARNER_HOME_TILES_DEFAULT: ReadonlySet<LearnerHomeTileName> = new Set<LearnerHomeTileName>(LEARNER_HOME_TILE_NAMES);

/**
 * Parses LEARNER_HOME_TILES. `undefined` (unset) is the W4-S cutover default, every tile; any string — the empty string
 * included — is an explicit list and selects exactly its known names (the rollback path).
 */
export function parseLearnerHomeTiles(raw: string | undefined): LearnerHomeTilesFlag {
  if (raw === undefined) return { tiles: new Set(LEARNER_HOME_TILES_DEFAULT), unknownCount: 0, defaulted: true };
  const listed = new Set<LearnerHomeTileName>();
  let unknownCount = 0;
  for (const part of raw.split(",")) {
    const name = part.trim().toLowerCase();
    if (name === "") continue;
    const tile = TILE_BY_LOWER.get(name);
    if (tile) listed.add(tile);
    else unknownCount += 1;
  }
  const tiles = new Set<LearnerHomeTileName>(LEARNER_HOME_TILE_NAMES.filter((name) => listed.has(name)));
  return { tiles, unknownCount, defaulted: false };
}

/** Both flags from `env` (default: the current process environment). */
export function readLearnerHomeFlags(env: LearnerHomeEnv = process.env): LearnerHomeFlags {
  return {
    compare: parseLearnerHomeCompare(env.LEARNER_HOME_COMPARE, env.NODE_ENV),
    tiles: parseLearnerHomeTiles(env.LEARNER_HOME_TILES),
  };
}

/** True iff this dashboard load is compared: always for `on`, never for `off`, with probability N% for `sample:N`. */
export function shouldCompareThisLoad(mode: LearnerHomeCompareMode, random: () => number = Math.random): boolean {
  if (mode.kind === "off") return false;
  if (mode.kind === "on") return true;
  return random() * 100 < mode.percent;
}
