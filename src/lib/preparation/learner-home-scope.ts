/**
 * @fileoverview W3-N7 — the §M13.4 forwarding wiring of the BFF: the user-scoped dashboard read becomes a
 * Preparation-scoped read whose scope is decided by the Spring Preparation owner.
 *
 *   verified session user  →  owner's selected Preparation (`./selected-preparation`, the authority)
 *                          →  LearnerHome read model (read-api)  →  served ONLY if it is scoped to that same Preparation
 *
 * WHICH CALL SITES (honest inventory, MIGRATION_ROADMAP §M13.4 against the M19/M20 fence):
 *  - The only learner-state read of the BFF that knows a Preparation at all is the LearnerHome read model
 *    (`readApi.getLearnerHome` v1): its response names the Preparation its tiles are scoped to (`preparationId`). That
 *    is the call site wired here (`src/app/(app)/dashboard-data.ts`, every routed tile and the background comparison).
 *  - Its REQUEST deliberately carries no Preparation ("the Preparation is NOT a request field: read-api resolves the
 *    learner's selected Preparation itself — a caller can never point the read at another Preparation"). So the BFF does
 *    not inject a key; it binds the read to the owner's selection: the response is accepted only when its `preparationId`
 *    IS the selected Preparation's id. Pointing read-api at a Preparation would be a contract change, not wiring.
 *  - Every Progress / Planner / Exams / Analytics owner read (the dashboard fan-out and every other learner page) stays
 *    user-scoped: no learner contract or service accepts a Preparation key (fences A2/A3 in
 *    `src/test/preparation-baseline-fence.test.ts`). Nothing here calls a learner service or forwards a key to one.
 *
 * DECISION TABLE (`scopeLearnerHome`), adapter flag on:
 *  - selection `resolved` and the read model is scoped to it            → served (`match`);
 *  - selection `resolved`, read model not yet resolved (`null`; every tile is then `warming` by contract)
 *                                                                        → passed through (`unresolved`): the tiles fall back;
 *  - selection `resolved`, read model scoped to ANOTHER Preparation      → `null` (`mismatch`);
 *  - selection `none` (the owner's typed NO_SELECTED_PREPARATION)        → `null` (`no_selection`) — read-api's own
 *    resolution (the migrated baseline) is NOT used as a substitute for a missing selection;
 *  - selection `unavailable` / `unauthenticated` / the resolver threw    → `null` (`selection_unavailable` / `unauthenticated`).
 * `null` is the existing "read model unavailable" signal: the dashboard serves the authoritative user-scoped fan-out for
 * those tiles (fail closed — a tile is never shown for a Preparation the owner did not confirm).
 * Adapter flag off (`disabled`): the read model passes through unchanged (`unscoped`) — the Wave 4 behaviour, with no
 * owner call and no session read by the adapter.
 *
 * Counters are in-process and carry outcomes only (no user or Preparation identifier).
 */

import "server-only";

import type { LearnerHomeCausalResponse } from "@kpss/contracts";
import { resolveSelectedPreparation, type SelectedPreparationResult } from "./selected-preparation";

export type LearnerHomeScopeOutcome =
  | "unscoped" // adapter disabled: unchanged Wave 4 behaviour
  | "read_model_unavailable" // read-api gave nothing (its own failure isolation): nothing to scope
  | "match"
  | "unresolved"
  | "mismatch"
  | "no_selection"
  | "selection_unavailable"
  | "unauthenticated";

export const LEARNER_HOME_SCOPE_OUTCOMES: readonly LearnerHomeScopeOutcome[] = [
  "unscoped",
  "read_model_unavailable",
  "match",
  "unresolved",
  "mismatch",
  "no_selection",
  "selection_unavailable",
  "unauthenticated",
];

export interface ScopedLearnerHome {
  readonly home: LearnerHomeCausalResponse | null;
  readonly outcome: LearnerHomeScopeOutcome;
}

/** Pure: binds one LearnerHome read to one owner selection (see the decision table above). */
export function scopeLearnerHome(home: LearnerHomeCausalResponse | null, selection: SelectedPreparationResult): ScopedLearnerHome {
  switch (selection.kind) {
    case "disabled":
      return { home, outcome: home === null ? "read_model_unavailable" : "unscoped" };
    case "none":
      return { home: null, outcome: "no_selection" };
    case "unavailable":
      return { home: null, outcome: "selection_unavailable" };
    case "unauthenticated":
      return { home: null, outcome: "unauthenticated" };
    case "resolved": {
      if (home === null) return { home: null, outcome: "read_model_unavailable" };
      if (home.preparationId === null) return { home, outcome: "unresolved" };
      return home.preparationId.toLowerCase() === selection.preparation.id.toLowerCase()
        ? { home, outcome: "match" }
        : { home: null, outcome: "mismatch" };
    }
  }
}

function emptyCounters(): Record<LearnerHomeScopeOutcome, number> {
  return Object.fromEntries(LEARNER_HOME_SCOPE_OUTCOMES.map((o) => [o, 0])) as Record<LearnerHomeScopeOutcome, number>;
}

let counters = emptyCounters();

/** A snapshot (copy) of the in-process scope counters. */
export function getLearnerHomeScopeCounters(): Record<LearnerHomeScopeOutcome, number> {
  return { ...counters };
}

export function resetLearnerHomeScopeCounters(): void {
  counters = emptyCounters();
}

export interface PreparationScopedLearnerHomeDeps {
  /** The owner's selection for the verified session user (the authority). */
  readonly resolveSelection: () => Promise<SelectedPreparationResult>;
  /** The user-scoped LearnerHome read (the edge client; `null` = unavailable, never throws by contract). */
  readonly readLearnerHome: () => Promise<LearnerHomeCausalResponse | null>;
}

/**
 * The LearnerHome read model bound to the owner's selected Preparation, or `null` (fail closed). Both reads run in
 * parallel, so the adapter adds no sequential latency to the dashboard; a throwing reader is treated as unavailable.
 */
export async function readScopedLearnerHome(deps: PreparationScopedLearnerHomeDeps): Promise<LearnerHomeCausalResponse | null> {
  const [home, selection] = await Promise.all([
    deps.readLearnerHome().catch(() => null),
    deps.resolveSelection().catch((): SelectedPreparationResult => ({ kind: "unavailable", reason: "transport" })),
  ]);
  const scoped = scopeLearnerHome(home, selection);
  counters[scoped.outcome] += 1;
  return scoped.home;
}

/** The process-wide wiring: the default (flag-gated) adapter of the live session as the authority. */
export function readPreparationScopedLearnerHome(
  readLearnerHome: () => Promise<LearnerHomeCausalResponse | null>,
): Promise<LearnerHomeCausalResponse | null> {
  return readScopedLearnerHome({ resolveSelection: resolveSelectedPreparation, readLearnerHome });
}
