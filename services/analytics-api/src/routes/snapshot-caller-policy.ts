/**
 * @fileoverview W4-N — endpoint-level CALLER AUTHORIZATION of the Analytics insight snapshot
 * route (`analytics.getInsightSnapshot` v1, `GET /v1/internal/insights/snapshot`).
 * Mirrors the Exams W4-M / Planner W4-L / Progress W4-E `routes/snapshot-caller-policy.ts`.
 *
 *  - AUTHENTICATION — "is this a valid internal workload credential?" — stays the
 *    accepted `requireServiceAuth` in `@kpss/service-core` over the existing
 *    `ANALYTICS_SERVICE_AUTH_CALLERS_JSON` registry (Stage 1) / legacy secret (Stage 0).
 *  - AUTHORIZATION — "may THIS authenticated workload invoke THIS route?" — is added
 *    here, and only for this route.
 *
 * The snapshot names a learner EXPLICITLY, so whoever may call it may read any
 * learner's insights (§SEC10 permission ceiling, §SEC12 confused deputy). The only
 * legitimate consumer is the Read API & Operational Projections workload; every other
 * workload, the Stage-0 universal-secret principal (§SEC11) and anything
 * unauthenticated are denied. The decision uses the principal authentication
 * RETURNED, never the raw `x-service-caller` header. The allowlist is owner-controlled
 * code, not configuration.
 */

import { createForbiddenError } from "@kpss/contracts";
import { requireServiceAuth, type RequestContext, type ServiceAuthPolicy, type ServicePrincipal } from "@kpss/service-core";

/** The canonical Stage-1 caller identity of the Read API & Operational Projections workload. */
export const INSIGHT_SNAPSHOT_READ_API_CALLER_ID = "read-api";

/** Exact string matches only — no wildcard, no prefix, no pattern. */
const ALLOWED_INSIGHT_SNAPSHOT_CALLERS: ReadonlySet<string> = new Set([INSIGHT_SNAPSHOT_READ_API_CALLER_ID]);

/**
 * The SAME message `requireServiceAuth` uses for a failed authentication, on purpose:
 * a caller must not be able to tell an invalid credential from an unallowlisted workload.
 */
const DENIAL_MESSAGE = "Invalid service authentication credential.";

/**
 * Authenticates the caller (unchanged), then authorizes it for the snapshot route.
 *
 * W4-N D10: snapshot caller policies are the ONLY call sites that opt in with
 * `{ allowProjectionReadCaller: true }`. Every other internal route of this owner
 * refuses the projection-read-only `read-api` workload centrally in
 * `@kpss/service-core` (same 403 message as an invalid credential).
 *
 * @throws ServiceError 403 FORBIDDEN — not authenticated, or authenticated but not an allowlisted caller
 */
export function requireInsightSnapshotCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy, { allowProjectionReadCaller: true });
  if (!ALLOWED_INSIGHT_SNAPSHOT_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}
