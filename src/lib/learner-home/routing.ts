/**
 * @fileoverview W4-Q — per-tile routing between the LearnerHome read model and the dashboard fan-out
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-Q"; MIGRATION_ROADMAP §M14 step 3).
 *
 * A tile listed in LEARNER_HOME_TILES is served from the read model unless the read model is unavailable or the tile is
 * `warming`; then (and only then) it falls back to its fan-out value. A tile that is NOT listed is untouched: its fan-out
 * runs exactly as before and the read model is not even fetched for it. The fan-out of a group of tiles (the dashboard's
 * core bundle) is skipped only when every tile of the group was served from the read model — the selective fallback.
 * W4-S: with LEARNER_HOME_TILES unset every tile is listed (`flags.ts`), so the fan-out runs only as that selective
 * fallback. Rollback = an explicit list without the tile; `LEARNER_HOME_TILES=` (empty) restores the full fan-out.
 *
 * W4-R (§R6): a listed tile whose read-model sources are BEHIND the session's causal highwater is served from the same
 * selective fallback (its group's authoritative read, at most once per request — never the full nine-tile fan-out); the
 * read is never retried or awaited for convergence.
 */

import "server-only";

import type { LearnerHomeCausalResponse, LearnerHomeTileName } from "@kpss/contracts";
import { LEARNER_HOME_TILE_NAMES } from "@kpss/contracts";
import { readModelTile, type DashboardTileValues } from "./dashboard-tiles";

export interface LearnerHomeRoutingTileCounters {
  /** Served from the read model. */
  readModel: number;
  /** Listed, but the read model was unavailable: served from the fan-out. */
  fallbackUnavailable: number;
  /** Listed, but the tile was warming: served from the fan-out. */
  fallbackWarming: number;
  /** W4-R: listed and ready, but a source was behind the session's causal highwater: served from the fan-out. */
  fallbackBehind: number;
}

function emptyRoutingCounters(): Record<LearnerHomeTileName, LearnerHomeRoutingTileCounters> {
  return Object.fromEntries(
    LEARNER_HOME_TILE_NAMES.map((name) => [name, { readModel: 0, fallbackUnavailable: 0, fallbackWarming: 0, fallbackBehind: 0 }]),
  ) as Record<LearnerHomeTileName, LearnerHomeRoutingTileCounters>;
}

let routingCounters = emptyRoutingCounters();

/** A snapshot (copy) of the in-process routing counters (listed tiles only ever count). */
export function getLearnerHomeRoutingCounters(): Record<LearnerHomeTileName, LearnerHomeRoutingTileCounters> {
  return Object.fromEntries(LEARNER_HOME_TILE_NAMES.map((name) => [name, { ...routingCounters[name] }])) as Record<
    LearnerHomeTileName,
    LearnerHomeRoutingTileCounters
  >;
}

export function resetLearnerHomeRoutingCounters(): void {
  routingCounters = emptyRoutingCounters();
}

function assign<K extends LearnerHomeTileName>(target: Partial<DashboardTileValues>, name: K, value: DashboardTileValues[K]): void {
  target[name] = value;
}

/**
 * Resolves the tiles `names` (one data group of the dashboard): listed tiles from the read model where it is ready, every
 * other tile from `fanOut`. `readModel` is called only when at least one of `names` is listed; `fanOut` only when at
 * least one of `names` is not served from the read model.
 */
export async function routeLearnerHomeTiles<K extends LearnerHomeTileName>(
  names: readonly K[],
  listed: ReadonlySet<LearnerHomeTileName>,
  readModel: () => Promise<LearnerHomeCausalResponse | null>,
  fanOut: () => Promise<Pick<DashboardTileValues, K>>,
): Promise<Pick<DashboardTileValues, K>> {
  const routed = names.filter((name) => listed.has(name));
  if (routed.length === 0) return fanOut();

  const home = await readModel().catch(() => null);
  const served: Partial<DashboardTileValues> = {};
  let servedCount = 0;
  for (const name of routed) {
    const result = readModelTile(home, name);
    if (result.kind === "ready") {
      assign(served, name, result.value);
      servedCount += 1;
      routingCounters[name].readModel += 1;
    } else if (result.reason === "warming") {
      routingCounters[name].fallbackWarming += 1;
    } else if (result.reason === "behind") {
      routingCounters[name].fallbackBehind += 1;
    } else {
      routingCounters[name].fallbackUnavailable += 1;
    }
  }

  if (servedCount === names.length) return served as Pick<DashboardTileValues, K>;
  const fan = await fanOut();
  return { ...fan, ...served };
}
