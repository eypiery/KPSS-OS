/**
 * @fileoverview Versioned Game Session REST Endpoints (/v1/sessions).
 * Implements Start, Query, Answer, and Finish flows with fail-closed token verification.
 */

import {
  requireAuthenticatedUser,
  type RequestContext,
  type HttpServer,
} from "@kpss/service-core";
import {
  createBadRequestError,
  type StartGameSessionRequest,
  type SubmitGameAnswerRequest,
} from "@kpss/contracts";
import type { GameDomainService } from "../domain/game-service.js";

export function registerSessionApiRoutes(
  server: HttpServer,
  gameService: GameDomainService
): void {
  // 1. Start Game Session
  server.post("/v1/sessions", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = (ctx.body ?? {}) as StartGameSessionRequest;

    return await gameService.startSession(userId, body, ctx.requestId);
  });

  // 2. Query Game Session
  server.get("/v1/sessions/:id", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const sessionId = ctx.params?.id || ctx.url.pathname.split("/").pop();

    if (!sessionId) {
      throw createBadRequestError("Missing session ID in URL", ctx.requestId);
    }

    return await gameService.getSession(userId, sessionId, ctx.requestId);
  });

  // 3. Submit Game Answer
  server.post("/v1/sessions/:id/answers", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const parts = ctx.url.pathname.split("/");
    // /v1/sessions/:id/answers -> parts[3] is :id
    const sessionId = ctx.params?.id || parts[3];

    if (!sessionId) {
      throw createBadRequestError("Missing session ID in URL", ctx.requestId);
    }

    const body = (ctx.body ?? {}) as SubmitGameAnswerRequest;
    if (!body.itemId) {
      throw createBadRequestError("Missing required field 'itemId'", ctx.requestId);
    }

    await gameService.assertUserRouteAllowed(userId, sessionId, ctx.requestId);
    return await gameService.submitAnswer(userId, sessionId, body, ctx.requestId);
  });

  // 4. Finish Game Session
  server.post("/v1/sessions/:id/finish", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const parts = ctx.url.pathname.split("/");
    // /v1/sessions/:id/finish -> parts[3] is :id
    const sessionId = ctx.params?.id || parts[3];

    if (!sessionId) {
      throw createBadRequestError("Missing session ID in URL", ctx.requestId);
    }

    await gameService.assertUserRouteAllowed(userId, sessionId, ctx.requestId);
    // W11-G: delegates to FinalizeGameSession (source "user-finish", version 1); same response shape and score.
    return await gameService.finishSession(userId, sessionId, ctx.requestId, {
      correlationId: ctx.lineage?.correlationId,
      causationId: ctx.lineage?.causationId,
    });
  });
}
