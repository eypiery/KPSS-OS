/**
 * @fileoverview Versioned AI Chat Endpoint (/v1/chat).
 * Supports token streaming (NDJSON) and complete JSON responses with fail-closed token verification.
 *
 * W10-A2 (D-W10-4): re-hosted on `orchestration/chat-service.ts` (the merged router / critic / catalog / providers).
 * Shapes, user-bearer auth and the fail-closed safety posture are unchanged; no owner context, no persistence.
 */

import {
  requireAuthenticatedUser,
  type RequestContext,
  type HttpServer,
} from "@kpss/service-core";
import {
  createBadRequestError,
  type AiChatRequest,
} from "@kpss/contracts";
import type { ChatService } from "../orchestration/chat-service.js";

export function registerChatRoutes(
  server: HttpServer,
  aiService: ChatService
): void {
  server.post("/v1/chat", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = (ctx.body ?? {}) as AiChatRequest;

    if (!body.message || typeof body.message !== "string" || body.message.trim().length === 0) {
      throw createBadRequestError("Missing required field 'message'", undefined, ctx.requestId);
    }

    const isStreaming =
      body.stream === true ||
      Boolean(ctx.req.headers["accept"]?.includes("application/x-ndjson")) ||
      Boolean(ctx.req.headers["accept"]?.includes("text/event-stream"));

    if (!isStreaming) {
      return await aiService.executeChat(userId, body, undefined, ctx.requestId);
    }

    // Set streaming headers
    ctx.res.writeHead(200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      Connection: "keep-alive",
    });

    const sendNdjson = (payload: unknown) => {
      if (!ctx.res.writableEnded) {
        ctx.res.write(`${JSON.stringify(payload)}\n`);
      }
    };

    try {
      const result = await aiService.executeChat(
        userId,
        body,
        (delta) => sendNdjson({ type: "token", text: delta }),
        ctx.requestId
      );

      sendNdjson({
        type: "done",
        content: result.content,
        provider: result.provider,
        model: result.model,
        usage: result.usage,
        invocations: result.invocations,
      });
    } catch (err) {
      sendNdjson({
        type: "error",
        message: err instanceof Error ? err.message : "AI generation failed",
      });
    } finally {
      if (!ctx.res.writableEnded) {
        ctx.res.end();
      }
    }
  });
}
