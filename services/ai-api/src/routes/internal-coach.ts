/**
 * @fileoverview W10-A2 — `POST /v1/internal/ai/coach/ask` (WAVE10 D-W10-5, §4 W10-A2 item 1): the Core → ai-api coach
 * transport, mounted ONLY when `AI_COACH_ORCHESTRATION_ENABLED` is on (wired by `routes/index.ts`).
 *
 *  - AUTHENTICATION: the accepted `requireServiceAuth` over ai-api's Stage-1 registry (`AI_SERVICE_AUTH_CALLERS_JSON`).
 *    A bearer token alone never reaches this route; the projection-read-only workload is refused centrally.
 *  - AUTHORIZATION: an exact allowlist of ONE caller, `core` (`AI_COACH_ASK_CALLER`). Every other authenticated workload
 *    gets the SAME 403 text as an invalid credential. The decision uses the principal authentication RETURNED.
 *  - VALIDATION: the closed body `{ userId, threadId?, message, image? }` (`isAiCoachAskRequest`); anything else is 400.
 *    The learner is the body's `userId`, which only Core (the authenticated session owner) can send.
 *  - The response is Core's browser NDJSON, one-to-one: zero or more `token`, then exactly one `done` or `error`. The coach
 *    service (W10-A1) persists the user message first and the assistant message only on success (no assistant row on
 *    failure), consumes exactly one rate-limit unit per ask and applies Core's fail-open critic-path safety (D-W10-14).
 *  - An `error` event carries only a safe message: a coach domain error's own text (the same allowlist Core's
 *    `toSafeError` applies to Core's AI domain errors), otherwise a fixed fallback. No provider detail, stack or id.
 */

import {
  AI_COACH_ASK_CALLER,
  AI_COACH_ASK_ROUTE_PATH,
  AI_COACH_ASK_STREAM_CONTENT_TYPE,
  createBadRequestError,
  createForbiddenError,
  isAiCoachAskRequest,
  toAiCoachAskNdjsonLine,
  type AiCoachAskStreamEvent,
} from "@kpss/contracts";
import { requireServiceAuth, type HttpServer, type RequestContext, type ServiceAuthPolicy, type ServicePrincipal } from "@kpss/service-core";
import type { CoachService } from "../orchestration/coach-service.js";
import { AiCoachDomainError } from "../orchestration/errors.js";

/** Exact string match only — owner-controlled code, never configuration. */
const ALLOWED_COACH_CALLERS: ReadonlySet<string> = new Set([AI_COACH_ASK_CALLER]);

/** The same message `requireServiceAuth` uses, on purpose: an unallowlisted workload looks like an invalid credential. */
const DENIAL_MESSAGE = "Invalid service authentication credential.";

/** Core's route fallback text (`toSafeError(err, "AI koç yanıt veremedi.", …)`). */
export const COACH_ASK_FALLBACK_ERROR_TEXT = "AI koç yanıt veremedi.";

/** Authenticates the caller, then authorizes it for the coach route. @throws ServiceError 403 */
export function requireCoachCaller(ctx: RequestContext, policy: ServiceAuthPolicy): ServicePrincipal {
  const principal = requireServiceAuth(ctx, policy);
  if (!ALLOWED_COACH_CALLERS.has(principal.callerId)) {
    throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);
  }
  return principal;
}

/** The safe, user-facing text of a coach failure. */
export function toSafeCoachErrorMessage(err: unknown): string {
  if (err instanceof AiCoachDomainError && err.message.trim().length > 0) return err.message;
  return COACH_ASK_FALLBACK_ERROR_TEXT;
}

export function registerInternalCoachRoute(server: HttpServer, coachService: CoachService, policy: ServiceAuthPolicy): void {
  server.post(AI_COACH_ASK_ROUTE_PATH, async (ctx: RequestContext): Promise<void> => {
    requireCoachCaller(ctx, policy);

    const body: unknown = ctx.body;
    if (!isAiCoachAskRequest(body)) {
      throw createBadRequestError("Body must be exactly { userId, threadId?, message, image? } with UUID ids.", undefined, ctx.requestId);
    }

    ctx.res.writeHead(200, {
      "Content-Type": AI_COACH_ASK_STREAM_CONTENT_TYPE,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });

    const send = (event: AiCoachAskStreamEvent): void => {
      if (!ctx.res.writableEnded) ctx.res.write(toAiCoachAskNdjsonLine(event));
    };

    try {
      const result = await coachService.ask(
        body.userId,
        {
          ...(body.threadId === undefined ? {} : { threadId: body.threadId }),
          message: body.message,
          ...(body.image === undefined ? {} : { imageDataUrl: body.image }),
        },
        { onToken: (delta) => send({ type: "token", text: delta }) },
      );
      send({
        type: "done",
        threadId: result.threadId,
        message: {
          id: result.message.id,
          threadId: result.message.threadId,
          userId: result.message.userId,
          role: result.message.role,
          content: result.message.content,
          createdAt: result.message.createdAt.toISOString(),
        },
        ...(result.usage === undefined ? {} : { usage: result.usage }),
      });
    } catch (err) {
      send({ type: "error", message: toSafeCoachErrorMessage(err) });
    } finally {
      if (!ctx.res.writableEnded) ctx.res.end();
    }
  });
}
