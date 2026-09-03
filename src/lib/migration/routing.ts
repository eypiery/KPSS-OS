/**
 * @fileoverview The migration routing decision function (W0-C1).
 *
 * Given a migration context and a request class, resolve which owner an
 * eligible request goes to. The decision is a single, explicit, inspectable
 * value — there is no code path that selects both owners.
 *
 * Wave 0 guarantees, in priority order:
 *   1. Unknown context                 -> legacy
 *   2. Kill switch engaged             -> legacy (overrides everything below)
 *   3. Missing / malformed config      -> legacy
 *   4. M8 state selects legacy         -> legacy
 *   5. M8 state selects target, but no
 *      target is provisioned (Wave 0)  -> legacy
 *   6. M8 state selects target AND a
 *      target is provisioned           -> target   (unreachable in Wave 0)
 */

import { authorityForState } from "./authority";
import {
  getMigrationContext,
  type MigrationContext,
} from "./contexts";
import {
  readConfiguredState,
  type MigrationRoutingConfig,
} from "./config";
import { isKillSwitchEngaged, type KillSwitchConfig } from "./kill-switch";
import {
  DEFAULT_MIGRATION_STATE,
  normalizeRequestClass,
  type RequestClass,
  type RoutingDecision,
} from "./types";

export interface ResolveRoutingInput {
  /** The migration context key. */
  context: string;
  /** The eligible request's class. Unknown is treated as `write`. */
  requestClass?: RequestClass | string;
  /** Parsed routing configuration. Omit to treat as unconfigured (default). */
  config?: MigrationRoutingConfig;
  /** Parsed kill-switch configuration. Omit to treat as disengaged. */
  killSwitch?: KillSwitchConfig;
}

/**
 * Resolves the routing decision for an already-looked-up context. Exposed so
 * the target-provisioned path can be exercised without minting a fake
 * production service in the registry.
 */
export function resolveRoutingDecisionForContext(
  context: MigrationContext,
  input: Omit<ResolveRoutingInput, "context">,
): RoutingDecision {
  const requestClass = normalizeRequestClass(input.requestClass);
  const base = { context: context.key, requestClass } as const;

  // 2. Kill switch overrides target selection AND configured state.
  if (isKillSwitchEngaged(context.key, input.killSwitch)) {
    const configured = readConfiguredState(input.config, context.key);
    return {
      ...base,
      authority: "legacy",
      migrationState: configured.present ? configured.state : DEFAULT_MIGRATION_STATE,
      killSwitchEngaged: true,
      source: "kill-switch",
      reason: `Migration kill switch engaged for "${context.key}"; eligible ${requestClass} traffic is forced to legacy authority (traffic fallback only).`,
    };
  }

  // 3. Missing / malformed configuration fails safe.
  const configured = readConfiguredState(input.config, context.key);
  if (configured.invalid) {
    return {
      ...base,
      authority: "legacy",
      migrationState: DEFAULT_MIGRATION_STATE,
      killSwitchEngaged: false,
      source: "invalid-config",
      reason: `Migration routing config for "${context.key}" is missing or unparseable; failing safe to legacy authority.`,
    };
  }

  // 4-6. Resolve via the M8 state machine.
  const state = configured.state;
  const selected = authorityForState(state, requestClass);

  if (selected === "target" && !context.targetProvisioned) {
    return {
      ...base,
      authority: "legacy",
      migrationState: state,
      killSwitchEngaged: false,
      source: "target-not-provisioned",
      reason: `State "${state}" would select the target owner for "${context.key}", but no target is provisioned; staying on legacy authority.`,
    };
  }

  return {
    ...base,
    authority: selected,
    migrationState: state,
    killSwitchEngaged: false,
    source: configured.present ? "configured-state" : "default",
    reason:
      selected === "legacy"
        ? `State "${state}" keeps eligible ${requestClass} traffic on legacy authority for "${context.key}".`
        : `State "${state}" routes eligible ${requestClass} traffic to the target owner for "${context.key}".`,
  };
}

/**
 * Resolves the routing decision for a context key. Unknown keys fail safe to
 * legacy authority.
 */
export function resolveRoutingDecision(input: ResolveRoutingInput): RoutingDecision {
  const requestClass = normalizeRequestClass(input.requestClass);
  const key = typeof input.context === "string" ? input.context.trim() : "";
  const context = getMigrationContext(key);

  if (!context) {
    return {
      context: key,
      requestClass,
      authority: "legacy",
      migrationState: DEFAULT_MIGRATION_STATE,
      killSwitchEngaged: false,
      source: "unknown-context",
      reason: `"${key}" is not a known migration context; defaulting to legacy authority.`,
    };
  }

  return resolveRoutingDecisionForContext(context, {
    requestClass,
    config: input.config,
    killSwitch: input.killSwitch,
  });
}
