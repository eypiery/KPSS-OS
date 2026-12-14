/**
 * @fileoverview W8-B — endpoint-level CALLER AUTHORIZATION of the Planner baseline route
 * (`planner.get-planner-baseline` v1, `GET /v1/internal/planner/planner-baseline`; WAVE8_EXECUTION_BRIEF T6).
 *
 * The route returns every learner's `program_days` and `tasks` rows, raw free text included, so "any authenticated
 * workload" is not enough (SEC10 permission ceiling, SEC12 confused deputy). Exactly ONE caller is allowed:
 * `platform-planner` (the Spring Planner backfill and parity). It is authenticated with the explicit
 * `allowPlannerBaselineCaller` opt-in — the ONLY call site that passes it, so the `platform-planner` credential unlocks
 * no other Planner route (central ceiling `PLANNER_BASELINE_ONLY_CALLER_IDS` in `@kpss/service-core`). Every other
 * workload (`read-api`, `core`, `platform-learning`, `platform-preparation`, …), the Stage-0 universal-secret principal
 * and anything unauthenticated get the SAME 403 message as an invalid credential, BEFORE the query string is parsed and
 * before the source is touched.
 *
 * The decision uses the principal authentication RETURNED, never the raw `x-service-caller` header. The allowlist is
 * owner-controlled code, not configuration.
 */

import { createForbiddenError, PLANNER_BASELINE_CALLER_ID } from "@kpss/contracts";
import { requireServiceAuth, type RequestContext, type ServiceAuthPolicy, type ServicePrincipal } from "@kpss/service-core";

/** The canonical Stage-1 caller identity of the Spring Planner workload (W8-C's `PLANNER_BASELINE_CALLER_ID`). */
export const PLANNER_BASELINE_PLATFORM_CALLER_ID: typeof PLANNER_BASELINE_CALLER_ID = PLANNER_BASELINE_CALLER_ID;

/** Exact string matches only — no wildcard, no prefix, no pattern. */
const ALLOWED_PLANNER_BASELINE_CALLERS: ReadonlySet<string> = new Set([PLANNER_BASELINE_PLATFORM_CALLER_ID]);

/** Identical to the `requireServiceAuth` failure message on purpose (no allowlist / workload existence oracle). */
const DENIAL_MESSAGE = "Invalid service authentication credential.";

/**
 * Authenticates (with the explicit opt-in) and authorizes the one allowlisted caller.
 *
 * @throws ServiceError 403 FORBIDDEN — not authenticated, or authenticated but not `platform-planner`
 */
export function requirePlannerBaselineCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy, { allowPlannerBaselineCaller: true });
  if (!ALLOWED_PLANNER_BASELINE_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}
