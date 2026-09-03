/**
 * @fileoverview Generic invariant evaluation (W0-C4).
 *
 * A reusable mechanism able to represent — later — critical migration-correctness
 * checks such as: deletion resurrection, cross-user isolation violation, a
 * duplicate logical row, an impossible state transition, aggregate conservation
 * failure.
 *
 * The core only RUNS invariants and records their results. It does NOT implement
 * any specific domain invariant (e.g. Account-Lifecycle tombstones) — those are
 * supplied by callers in later waves.
 */

import type { InvariantCheck, InvariantResult } from "./types";

/**
 * Evaluates a list of invariants against a shared context. Results are sorted by
 * name for deterministic reporting; a duplicate invariant name throws (a
 * configuration error, not a data mismatch).
 */
export function evaluateInvariants<TContext>(
  checks: readonly InvariantCheck<TContext>[],
  context: TContext,
): InvariantResult[] {
  const seen = new Set<string>();
  const results: InvariantResult[] = [];

  for (const check of checks) {
    if (seen.has(check.name)) {
      throw new Error(`Duplicate invariant name: "${check.name}".`);
    }
    seen.add(check.name);

    const outcome = check.evaluate(context);
    results.push({
      name: check.name,
      description: check.description,
      satisfied: outcome.satisfied,
      ...(outcome.detail !== undefined ? { detail: outcome.detail } : {}),
      ...(outcome.offendingKeys && outcome.offendingKeys.length > 0
        ? { offendingKeys: [...outcome.offendingKeys].sort() }
        : {}),
    });
  }

  return results.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/**
 * Small helper for the common "no row identity may appear on both a
 * `deleted`/`tombstoned` list and a live set" shape, without committing to any
 * particular deletion model. Callers pass the two key collections.
 */
export function makeNoResurrectionInvariant(
  name: string,
  options: { deletedKeys: Iterable<string>; liveKeys: Iterable<string>; description?: string },
): InvariantCheck<unknown> {
  const deleted = new Set(options.deletedKeys);
  return {
    name,
    description:
      options.description ??
      "A logically-deleted row identity must not reappear in the live row-set.",
    evaluate: () => {
      const resurrected = [...new Set(options.liveKeys)].filter((key) => deleted.has(key)).sort();
      return resurrected.length === 0
        ? { satisfied: true }
        : {
            satisfied: false,
            detail: `${resurrected.length} deleted row identit${resurrected.length === 1 ? "y" : "ies"} reappeared`,
            offendingKeys: resurrected,
          };
    },
  };
}
