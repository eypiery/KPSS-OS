/**
 * @fileoverview Defensive parsing of the migration routing configuration.
 *
 * Wave 0 / W0-C1. These readers NEVER throw. A missing, empty, malformed, or
 * unknown configuration resolves to the safe default (legacy authority) — a bad
 * config can only ever fail *towards* legacy, never towards a future target.
 */

import { isKnownMigrationContext } from "./contexts";
import { parseKillSwitch, type KillSwitchConfig } from "./kill-switch";
import { DEFAULT_MIGRATION_STATE, isMigrationState, type MigrationState } from "./types";

/** Environment variable holding per-context migration states (JSON or `k=STATE` list). */
export const ENV_MIGRATION_ROUTING = "MIGRATION_ROUTING_STATES";
/** Environment variable holding the kill-switch value. */
export const ENV_MIGRATION_KILL_SWITCH = "MIGRATION_KILL_SWITCH";

export interface MigrationRoutingConfig {
  /** Context key -> configured migration state. Only recognised entries are kept. */
  states: ReadonlyMap<string, MigrationState>;
  /** The raw value was present but could not be understood as a whole. */
  malformed: boolean;
}

export const EMPTY_ROUTING_CONFIG: MigrationRoutingConfig = {
  states: new Map(),
  malformed: false,
};

function parseCompactList(trimmed: string): MigrationRoutingConfig {
  const states = new Map<string, MigrationState>();
  const pairs = trimmed.split(/[\s,;]+/).filter(Boolean);
  if (pairs.length === 0) return EMPTY_ROUTING_CONFIG;

  for (const pair of pairs) {
    const eq = pair.indexOf("=");
    const key = eq >= 0 ? pair.slice(0, eq).trim() : "";
    const value = eq >= 0 ? pair.slice(eq + 1).trim() : "";
    if (key && isKnownMigrationContext(key) && isMigrationState(value)) {
      states.set(key, value);
    } else {
      // Global fail-safe (MEDIUM-2): any invalid token rejects the entire configuration
      return { states: new Map(), malformed: true };
    }
  }
  return { states, malformed: false };
}

/**
 * Parses the routing configuration. Accepts a JSON object
 * (`{"planner":"SHADOWING"}`) or a compact list (`planner=SHADOWING,learning=BACKFILLING`).
 *
 * Global Fail-Safe Guarantee (MEDIUM-2):
 * If ANY context key, migration state, value, or entry is invalid or malformed,
 * the ENTIRE configuration is rejected (fails safe to legacy default authority).
 * Mixed-validity configs are never partially accepted.
 */
export function parseMigrationRoutingConfig(
  raw: string | undefined | null,
): MigrationRoutingConfig {
  if (raw == null) return EMPTY_ROUTING_CONFIG;
  const trimmed = raw.trim();
  if (trimmed === "") return EMPTY_ROUTING_CONFIG;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return parseCompactList(trimmed);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { states: new Map(), malformed: true };
  }

  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length === 0) {
    return EMPTY_ROUTING_CONFIG;
  }

  const states = new Map<string, MigrationState>();
  for (const [key, value] of entries) {
    if (isKnownMigrationContext(key) && isMigrationState(value)) {
      states.set(key, value);
    } else {
      // Global fail-safe (MEDIUM-2): any invalid entry rejects the entire configuration
      return { states: new Map(), malformed: true };
    }
  }
  return { states, malformed: false };
}

export interface ConfiguredState {
  state: MigrationState;
  /** The config was present but unusable — the caller should fail safe. */
  invalid: boolean;
  /** An explicit, valid state was configured for this context. */
  present: boolean;
}

/**
 * Resolves the migration state for one context from a parsed config, failing
 * safe. A wholly-malformed or rejected mixed config yields `invalid`; a valid config
 * that simply has no entry for the context yields the default state (not an error).
 */
export function readConfiguredState(
  config: MigrationRoutingConfig | undefined,
  context: string,
): ConfiguredState {
  if (!config) {
    return { state: DEFAULT_MIGRATION_STATE, invalid: false, present: false };
  }
  if (config.malformed) {
    return { state: DEFAULT_MIGRATION_STATE, invalid: true, present: false };
  }
  const state = config.states.get(context);
  if (!state) {
    return { state: DEFAULT_MIGRATION_STATE, invalid: false, present: false };
  }
  return { state, invalid: false, present: true };
}

/** Reads the live routing configuration from the environment (never throws). */
export function getMigrationRoutingConfig(): MigrationRoutingConfig {
  return parseMigrationRoutingConfig(process.env[ENV_MIGRATION_ROUTING]);
}

/** Reads the live kill-switch configuration from the environment (never throws). */
export function getKillSwitchConfig(): KillSwitchConfig {
  return parseKillSwitch(process.env[ENV_MIGRATION_KILL_SWITCH]);
}
