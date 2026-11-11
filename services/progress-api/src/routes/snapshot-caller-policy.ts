/**
 * @fileoverview W4-E — endpoint-level CALLER AUTHORIZATION of the Progress study-session snapshot route
 * (`progress.getStudySessionSnapshot` v1, `GET /v1/internal/progress/study-sessions/snapshot`).
 *
 * Authentication and authorization are kept apart:
 *
 *  - AUTHENTICATION — "is this a valid internal workload credential?" — stays exactly where it was: the accepted M9.5
 *    `requireServiceAuth` in `@kpss/service-core`. Nothing about the Stage-1 caller/credential binding or the Stage-0
 *    compatibility path is changed or re-implemented here.
 *  - AUTHORIZATION — "may THIS authenticated workload invoke THIS route?" — is added here, and only for this route.
 *
 * "Any authenticated workload" is not enough for the snapshot: it names a learner EXPLICITLY, so whoever may call it may
 * read any learner's study sessions (§SEC10 permission ceiling, §SEC12 confused deputy). The only legitimate consumer is
 * the Read API & Operational Projections workload, so that is the only caller allowed. Everything else is denied — the
 * other registered workloads (even though they hold Progress credentials for OTHER operations), the Stage-0 universal-secret
 * principal (§SEC11), and anything unauthenticated.
 *
 * The decision is made on the principal the authentication step RETURNED, never on the raw `x-service-caller` header: that
 * header is only a lookup key for the credential registry and is ignored entirely in Stage 0, where a spoofed value would
 * otherwise be believed.
 *
 * The caller id is a NON-SECRET identity. The credential that proves it lives only in the deployment's Stage-1 registry
 * (`PROGRESS_SERVICE_AUTH_CALLERS_JSON`); nothing here, and nothing committed, holds one. The allowlist itself is
 * owner-controlled code, not configuration: an environment-driven allowlist would let a deployment widen access silently.
 */

import { createForbiddenError } from "@kpss/contracts";
import { requireServiceAuth, type RequestContext, type ServiceAuthPolicy, type ServicePrincipal } from "@kpss/service-core";

/** The canonical Stage-1 caller identity of the Read API & Operational Projections workload. */
export const PROGRESS_SNAPSHOT_READ_API_CALLER_ID = "read-api";

/** Exact string matches only — no wildcard, no prefix, no pattern. */
const ALLOWED_PROGRESS_SNAPSHOT_CALLERS: ReadonlySet<string> = new Set([PROGRESS_SNAPSHOT_READ_API_CALLER_ID]);

/**
 * The SAME message `requireServiceAuth` uses for a failed authentication, on purpose: a caller must not be able to tell an
 * invalid credential from an unallowlisted workload (that would reveal that a workload exists, that an allowlist exists and
 * what it looks like). A test pins the two denial bodies to each other so they cannot drift apart.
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
 * @returns the authenticated principal of the allowlisted workload
 */
export function requireProgressSnapshotCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy, { allowProjectionReadCaller: true });
  if (!ALLOWED_PROGRESS_SNAPSHOT_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}
