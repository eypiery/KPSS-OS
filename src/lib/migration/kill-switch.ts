/**
 * @fileoverview Migration traffic kill switch (W0-C2 / MIGRATION_ROADMAP §M10).
 *
 * The kill switch is TRAFFIC FALLBACK ONLY. It forces eligible traffic for a
 * context back to the legacy authority and overrides any target-routing
 * selection. It is NOT a database rollback, NOT a reverse data migration, NOT a
 * dual-write, and NOT permission to resurrect a stale writer after a future
 * divergence — it only changes where synchronous traffic goes, right now.
 *
 * Unknown / malformed state prefers the safe legacy path: a value that is
 * present but yields nothing usable is treated as a GLOBAL engage.
 */

import { isKnownMigrationContext } from "./contexts";

export interface KillSwitchConfig {
  /** True -> every context is forced to legacy authority. */
  global: boolean;
  /** Explicit per-context engagement. */
  contexts: ReadonlySet<string>;
  /** The raw value could not be fully understood; we failed safe. */
  malformed: boolean;
}

export const DISENGAGED_KILL_SWITCH: KillSwitchConfig = {
  global: false,
  contexts: new Set(),
  malformed: false,
};

const GLOBAL_TOKENS = new Set(["*", "all", "true", "1", "on", "engage", "engaged"]);
const DISENGAGED_TOKENS = new Set(["false", "0", "off", "none", "disengage", "disengaged"]);

/**
 * Parses the kill-switch configuration value.
 *
 *   unset / empty / "false" / "off" / "none" -> disengaged
 *   "*" / "all" / "true" / "1" / "on"        -> global engage
 *   "planner,learning"                       -> engage those contexts
 *   present but nothing usable               -> global engage (fail safe), malformed
 */
export function parseKillSwitch(raw: string | undefined | null): KillSwitchConfig {
  if (raw == null) return DISENGAGED_KILL_SWITCH;
  const trimmed = raw.trim();
  if (trimmed === "") return DISENGAGED_KILL_SWITCH;

  const lowered = trimmed.toLowerCase();
  if (GLOBAL_TOKENS.has(lowered)) {
    return { global: true, contexts: new Set(), malformed: false };
  }
  if (DISENGAGED_TOKENS.has(lowered)) {
    return DISENGAGED_KILL_SWITCH;
  }

  const tokens = trimmed
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const engaged = new Set<string>();
  let unrecognized = 0;
  for (const token of tokens) {
    if (GLOBAL_TOKENS.has(token.toLowerCase())) {
      return { global: true, contexts: new Set(), malformed: false };
    }
    if (isKnownMigrationContext(token)) {
      engaged.add(token);
    } else {
      unrecognized += 1;
    }
  }

  if (engaged.size === 0) {
    // The operator clearly set something, but none of it is usable. Fail safe:
    // force legacy everywhere rather than risk honouring a target selection.
    return { global: true, contexts: new Set(), malformed: true };
  }

  return { global: false, contexts: engaged, malformed: unrecognized > 0 };
}

/** True iff the kill switch is engaged for `context`. */
export function isKillSwitchEngaged(
  context: string,
  config: KillSwitchConfig = DISENGAGED_KILL_SWITCH,
): boolean {
  if (config.global) return true;
  return config.contexts.has(context);
}
