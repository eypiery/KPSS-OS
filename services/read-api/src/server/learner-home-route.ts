/**
 * @fileoverview W4-O — the ONE read route of the Read API: `readApi.getLearnerHome` v1 over
 * `GET /v1/internal/learner-home?userId=` (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O").
 *
 *  - AUTHENTICATION is the accepted `requireServiceAuth` of `@kpss/service-core` over this server's Stage-1 caller registry
 *    (`READ_API_SERVICE_AUTH_CALLERS_JSON`). The projection-read-only workload (`read-api` itself) is refused centrally:
 *    this call site never opts in.
 *  - AUTHORIZATION is an exact allowlist of ONE caller — `core`, the BFF (the contract's `LEARNER_HOME_CALLER`). The route
 *    names a learner explicitly, so whoever may call it may read any learner's home (§SEC10 / §SEC12); every other
 *    authenticated workload gets the SAME 403 message as an invalid credential. The decision uses the principal
 *    authentication RETURNED, never the raw `x-service-caller` header.
 *  - VALIDATION: exactly one query parameter, `userId`, a strict UUID (the contract predicate) — otherwise 400. Auth runs
 *    first, so an unauthenticated caller learns nothing about the request shape.
 *  - A learner behind the local anti-resurrection fence is 404; an unknown (not yet bootstrapped) learner is a 200 whose
 *    every tile is `warming` (the contract's unresolved-Preparation rule), never an error.
 *  - Errors never echo the learner id.
 */

import {
  LEARNER_HOME_CALLER,
  LEARNER_HOME_ROUTE_PATH,
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  isLearnerHomeRequest,
} from "@kpss/contracts";
import { requireServiceAuth, type HttpServer, type RequestContext, type ServiceAuthPolicy, type ServicePrincipal } from "@kpss/service-core";
import type postgres from "postgres";
import type { ProjectionIdentity } from "../projection/model.js";
import { readLearnerHome } from "../projection/learner-home-read-model.js";

/** Exact string matches only — no wildcard, no prefix, no pattern. Owner-controlled code, not configuration. */
const ALLOWED_LEARNER_HOME_CALLERS: ReadonlySet<string> = new Set([LEARNER_HOME_CALLER]);

/** The same message `requireServiceAuth` uses, on purpose: an unallowlisted workload looks like an invalid credential. */
const DENIAL_MESSAGE = "Invalid service authentication credential.";

/** Authenticates the caller, then authorizes it for the LearnerHome route. @throws ServiceError 403 */
export function requireLearnerHomeCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy);
  if (!ALLOWED_LEARNER_HOME_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}

export interface LearnerHomeRouteDeps {
  readonly sql: postgres.Sql;
  readonly policy: ServiceAuthPolicy;
  /** Default: the runtime's LearnerHome projection identity. */
  readonly projection?: ProjectionIdentity;
  /** The composition clock (test seam). */
  readonly now?: () => Date;
}

export function registerLearnerHomeRoute(server: HttpServer, deps: LearnerHomeRouteDeps): void {
  server.get(LEARNER_HOME_ROUTE_PATH, async (ctx: RequestContext) => {
    requireLearnerHomeCaller(ctx, deps.policy);

    const names = [...ctx.url.searchParams.keys()];
    const userIds = ctx.url.searchParams.getAll("userId");
    const request = { userId: userIds[0] };
    if (names.some((n) => n !== "userId") || userIds.length !== 1 || !isLearnerHomeRequest(request)) {
      throw createBadRequestError("Query must be exactly one userId, a UUID.", ctx.requestId);
    }

    const outcome = await readLearnerHome(deps.sql, request.userId, {
      ...(deps.projection === undefined ? {} : { projection: deps.projection }),
      ...(deps.now === undefined ? {} : { now: deps.now() }),
    });
    if (outcome.status === "fenced") throw createNotFoundError("Learner home is not available.", ctx.requestId);
    ctx.res.setHeader("Cache-Control", "no-store");
    return outcome.response;
  });
}
