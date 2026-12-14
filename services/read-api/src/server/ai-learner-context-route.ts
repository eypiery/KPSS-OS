/**
 * @fileoverview W10-P — the AI learner-context read route of the Read API: `readApi.getAiLearnerContext` v1 over
 * `GET /v1/internal/ai-learner-context?userId=` (WAVE10_EXECUTION_BRIEF §4 "W10-P", D-W10-2). It is registered by the read
 * server ONLY when `READ_API_AI_LEARNER_CONTEXT_ENABLED` is on (off by default).
 *
 *  - AUTHENTICATION is the accepted `requireServiceAuth` of `@kpss/service-core` over the read server's Stage-1 caller
 *    registry, passing W10-H's explicit `{ allowAiPlatformReadCaller: true }` opt-in (W10-K item 3). The projection-read-only
 *    workload (`read-api` itself) is refused centrally: this call site never opts in to `allowProjectionReadCaller`.
 *  - AUTHORIZATION is an exact allowlist of ONE caller — `ai-api` (the contract's `AI_LEARNER_CONTEXT_CALLER`). Never the
 *    BFF `core`: the BFF reads the LearnerHome route, not this one. The route names a learner explicitly, so whoever may
 *    call it may read any learner's context (§SEC10 / §SEC12); every other authenticated workload gets the SAME 403 message
 *    as an invalid credential. The decision uses the principal authentication RETURNED, never the raw caller header.
 *  - VALIDATION: exactly one `userId`, a strict UUID (the contract predicate); any other parameter or shape is 400. Auth runs
 *    first, so an unauthenticated caller learns nothing about the request shape.
 *  - A learner behind the local anti-resurrection fence is 404; an unknown (not yet bootstrapped) learner is a 200 `warming`
 *    response (the contract's unresolved-scope rule), never an error. `Cache-Control: no-store`.
 *  - The route holds no SQL and names no scope key: it delegates to the read model. Errors never echo the learner id.
 */

import {
  AI_LEARNER_CONTEXT_CALLER,
  AI_LEARNER_CONTEXT_ROUTE_PATH,
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  isGetAiLearnerContextRequest,
  type GetAiLearnerContextResponse,
} from "@kpss/contracts";
import { requireServiceAuth, type HttpServer, type RequestContext, type ServiceAuthPolicy, type ServicePrincipal } from "@kpss/service-core";
import type postgres from "postgres";
import type { ProjectionIdentity } from "../projection/model.js";
import { readAiLearnerContext } from "../projection/ai-learner-context-read-model.js";

/** Exact string matches only — no wildcard, no prefix, no pattern. Owner-controlled code, not configuration. */
const ALLOWED_AI_LEARNER_CONTEXT_CALLERS: ReadonlySet<string> = new Set([AI_LEARNER_CONTEXT_CALLER]);

/** The same message `requireServiceAuth` uses, on purpose: an unallowlisted workload looks like an invalid credential. */
const DENIAL_MESSAGE = "Invalid service authentication credential.";

/** Authenticates the caller (with W10-H's AI-platform opt-in), then authorizes it for the AI learner-context route. @throws ServiceError 403 */
export function requireAiLearnerContextCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy, { allowAiPlatformReadCaller: true });
  if (!ALLOWED_AI_LEARNER_CONTEXT_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}

export interface AiLearnerContextRouteDeps {
  readonly sql: postgres.Sql;
  readonly policy: ServiceAuthPolicy;
  /** Default: the version the read pointer names. */
  readonly projection?: ProjectionIdentity;
  /** The composition clock (test seam). */
  readonly now?: () => Date;
}

export function registerAiLearnerContextRoute(server: HttpServer, deps: AiLearnerContextRouteDeps): void {
  server.get(AI_LEARNER_CONTEXT_ROUTE_PATH, async (ctx: RequestContext): Promise<GetAiLearnerContextResponse> => {
    requireAiLearnerContextCaller(ctx, deps.policy);

    const names = [...ctx.url.searchParams.keys()];
    const userIds = ctx.url.searchParams.getAll("userId");
    const request = { userId: userIds[0] };
    if (names.some((n) => n !== "userId") || userIds.length !== 1 || !isGetAiLearnerContextRequest(request)) {
      throw createBadRequestError("Query must be exactly one userId, a UUID.", ctx.requestId);
    }

    const outcome = await readAiLearnerContext(deps.sql, request.userId, {
      ...(deps.projection === undefined ? {} : { projection: deps.projection }),
      ...(deps.now === undefined ? {} : { now: deps.now() }),
    });
    if (outcome.status === "fenced") throw createNotFoundError("AI learner context is not available.", ctx.requestId);
    ctx.res.setHeader("Cache-Control", "no-store");
    return outcome.response;
  });
}
