/**
 * @fileoverview W9-B — endpoint-level CALLER AUTHORIZATION of the Exams historical-results-baseline route
 * (`assessment.get-historical-results-baseline` v1, `GET /v1/internal/exams/historical-results-baseline`;
 * WAVE9_EXECUTION_BRIEF T9).
 *
 * The route returns every user's full exam set, free text included, so "any authenticated workload" is not enough
 * (SEC10 permission ceiling, SEC12 confused deputy). Exactly ONE caller is allowed: `platform-assessment` (the Spring
 * Assessment backfill and parity). It is authenticated with the explicit `allowAssessmentBaselineCaller` opt-in — the
 * ONLY call site that passes it, so the `platform-assessment` credential unlocks no other Exams route (central ceiling
 * `ASSESSMENT_BASELINE_ONLY_CALLER_IDS` in `@kpss/service-core`). Every other workload (`read-api`, `core`,
 * `platform-preparation`, …), the Stage-0 universal-secret principal and anything unauthenticated get the SAME 403
 * message as an invalid credential, BEFORE the query string is parsed and before the source is touched.
 *
 * The decision uses the principal authentication RETURNED, never the raw `x-service-caller` header. The allowlist is
 * owner-controlled code, not configuration.
 */

import { ASSESSMENT_HISTORICAL_BASELINE_CALLER_ID, createForbiddenError } from "@kpss/contracts";
import { requireServiceAuth, type RequestContext, type ServiceAuthPolicy, type ServicePrincipal } from "@kpss/service-core";

/** The canonical Stage-1 caller identity of the Spring Assessment workload. */
export const ASSESSMENT_BASELINE_CALLER_ID = ASSESSMENT_HISTORICAL_BASELINE_CALLER_ID;

const ALLOWED_ASSESSMENT_BASELINE_CALLERS: ReadonlySet<string> = new Set([ASSESSMENT_BASELINE_CALLER_ID]);

/** Identical to the `requireServiceAuth` failure message on purpose (no allowlist / workload existence oracle). */
const DENIAL_MESSAGE = "Invalid service authentication credential.";

/**
 * Authenticates (with the explicit opt-in) and authorizes the one allowlisted caller.
 *
 * @throws ServiceError 403 FORBIDDEN — not authenticated, or authenticated but not `platform-assessment`
 */
export function requireAssessmentBaselineCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy, { allowAssessmentBaselineCaller: true });
  if (!ALLOWED_ASSESSMENT_BASELINE_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}
