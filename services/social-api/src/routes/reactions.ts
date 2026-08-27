/**
 * @fileoverview Like and Reaction routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerReactionRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.post("/v1/posts/:id/reactions", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const postId = ctx.params.id;
    const success = await socialService.likePost(userId, postId);
    return { success, isLiked: true };
  });

  server.delete("/v1/posts/:id/reactions", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const postId = ctx.params.id;
    const success = await socialService.unlikePost(userId, postId);
    return { success, isLiked: false };
  });
}
