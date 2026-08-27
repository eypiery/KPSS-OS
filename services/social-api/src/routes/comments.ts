/**
 * @fileoverview Comment routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { CreateSocialCommentRequest } from "@kpss/contracts";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerCommentRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.post("/v1/posts/:id/comments", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const postId = ctx.params.id;
    const body = (ctx.body ?? {}) as CreateSocialCommentRequest;
    return await socialService.createComment(userId, postId, body);
  });

  server.get("/v1/posts/:id/comments", async (ctx: RequestContext) => {
    const viewerId = ctx.user?.sub ?? "";
    const postId = ctx.params.id;
    const limit = ctx.query.limit ? parseInt(ctx.query.limit, 10) : undefined;
    const cursor = ctx.query.cursor;
    return await socialService.getComments(viewerId, postId, cursor, limit);
  });

  server.delete("/v1/comments/:id", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const commentId = ctx.params.id;
    const success = await socialService.deleteComment(userId, commentId);
    return { success };
  });
}
