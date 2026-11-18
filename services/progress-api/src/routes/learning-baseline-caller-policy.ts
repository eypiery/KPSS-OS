/**
 * @fileoverview W7-B — endpoint-level CALLER AUTHORIZATION of the Progress learning-baseline route
 * (`progress.get-learning-baseline` v1, `GET /v1/internal/progress/learning-baseline`; WAVE7_EXECUTION_BRIEF T6).
 *
 * The route returns every learner's five Learning datasets, raw free text included, so "any authenticated workload" is
 * not enough (SEC10 permission ceiling, SEC12 confused deputy). Exactly ONE caller is allowed: `platform-learning` (the
 * Spring Learning backfill and parity). It is authenticated with the explicit `allowLearningBaselineCaller` opt-in — the
 * ONLY call site that passes it, so the `platform-learning` credential unlocks no other Progress route (central ceiling
 * `LEARNING_BASELINE_ONLY_CALLER_IDS` in `@kpss/service-core`). Every other workload (`read-api`, `core`,
 * `platform-preparation`, …), the Stage-0 universal-secret principal and anything unauthenticated get the SAME 403
 * message as an invalid credential, BEFORE the query string is parsed and before the source is touched.
 *
 * The decision uses the principal authentication RETURNED, never the raw `x-service-caller` header. The allowlist is
 * owner-controlled code, not configuration.
 */

import { createForbiddenError } from "@kpss/contracts";
import { requireServiceAuth, type RequestContext, type ServiceAuthPolicy, type ServicePrincipal } from "@kpss/service-core";

/** The canonical Stage-1 caller identity of the Spring Learning workload. */
export const LEARNING_BASELINE_CALLER_ID = "platform-learning";

const ALLOWED_LEARNING_BASELINE_CALLERS: ReadonlySet<string> = new Set([LEARNING_BASELINE_CALLER_ID]);

/** Identical to the `requireServiceAuth` failure message on purpose (no allowlist / workload existence oracle). */
const DENIAL_MESSAGE = "Invalid service authentication credential.";

/**
 * Authenticates (with the explicit opt-in) and authorizes the one allowlisted caller.
 *
 * @throws ServiceError 403 FORBIDDEN — not authenticated, or authenticated but not `platform-learning`
 */
export function requireLearningBaselineCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy, { allowLearningBaselineCaller: true });
  if (!ALLOWED_LEARNING_BASELINE_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}
