/**
 * @fileoverview W11-G — game-api-local duplicate counter for `FinalizeGameSession` (§M41 R22).
 *
 * An in-process counter `game_finalize_duplicates_total{outcome="replay"|"conflict"}`:
 *  - `replay`   — a command (user `/finish` or the internal command) that matched the committed finalization and was
 *                 answered `ALREADY_COMMITTED` without a second durable effect;
 *  - `conflict` — a command that was refused with `FINALIZATION_CONFLICT`.
 *
 * It is deliberately NOT part of `RedMetricsRegistry` (`packages/service-core`), which records only HTTP RED
 * observations and has no counter API. It is exposed on the app instance (`app.finalizeMetrics.snapshot()`);
 * exporting it through the shared observability path is `W11-OWN-11`.
 */

export const GAME_FINALIZE_DUPLICATES_METRIC = "game_finalize_duplicates_total" as const;

export const FINALIZE_DUPLICATE_OUTCOMES = ["replay", "conflict"] as const;
export type FinalizeDuplicateOutcome = (typeof FINALIZE_DUPLICATE_OUTCOMES)[number];

export interface FinalizeMetricsSnapshot {
  readonly name: typeof GAME_FINALIZE_DUPLICATES_METRIC;
  readonly values: Readonly<Record<FinalizeDuplicateOutcome, number>>;
}

export class FinalizeMetrics {
  private replay = 0;
  private conflict = 0;

  public increment(outcome: FinalizeDuplicateOutcome): void {
    if (outcome === "replay") this.replay += 1;
    else if (outcome === "conflict") this.conflict += 1;
    else throw new Error(`Unknown ${GAME_FINALIZE_DUPLICATES_METRIC} outcome`);
  }

  public snapshot(): FinalizeMetricsSnapshot {
    return Object.freeze({
      name: GAME_FINALIZE_DUPLICATES_METRIC,
      values: Object.freeze({ replay: this.replay, conflict: this.conflict }),
    });
  }
}
