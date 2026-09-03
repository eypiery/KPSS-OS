/**
 * @fileoverview Migration routing control plane (Wave 0 / W0-C1 + W0-C2).
 *
 * A narrow BFF-level seam that makes later context migrations *routable* without
 * moving any authority now. In Wave 0 every call resolves to legacy authority.
 *
 * There is deliberately no feature-flag platform here — one decision function,
 * one context registry, one kill switch, two environment variables.
 *
 * Intended integration (a later wave, not Wave 0):
 *
 *   const decision = resolveMigrationRoute("planner", "write");
 *   const baseUrl = decision.authority === "target"
 *     ? process.env.PLANNER_TARGET_BASE_URL
 *     : process.env.PLANNER_API_BASE_URL;
 *
 * Wave 0 keeps `decision.authority === "legacy"` for every context, so the
 * edge clients are left untouched.
 */

export * from "./types";
export * from "./contexts";
export * from "./authority";
export * from "./kill-switch";
export * from "./config";
export * from "./routing";
export * from "./signals";

import { getKillSwitchConfig, getMigrationRoutingConfig } from "./config";
import { resolveRoutingDecision } from "./routing";
import { DEFAULT_REQUEST_CLASS, type RequestClass, type RoutingDecision } from "./types";

/**
 * Production entry point: resolve how an eligible request for `context` should
 * be routed, reading the live (defensively parsed) migration configuration and
 * kill switch from the environment.
 *
 * WAVE 0: returns `authority: "legacy"` for every context and every input.
 */
export function resolveMigrationRoute(
  context: string,
  requestClass: RequestClass = DEFAULT_REQUEST_CLASS,
): RoutingDecision {
  return resolveRoutingDecision({
    context,
    requestClass,
    config: getMigrationRoutingConfig(),
    killSwitch: getKillSwitchConfig(),
  });
}
