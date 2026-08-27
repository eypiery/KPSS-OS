/**
 * @fileoverview Follow and Block routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerFollowRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.post("/v1/follows/:id", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const targetUserId = ctx.params.id;
    const success = await socialService.followUser(userId, targetUserId);
    return { success, isFollowing: true };
  });

  server.delete("/v1/follows/:id", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const targetUserId = ctx.params.id;
    const success = await socialService.unfollowUser(userId, targetUserId);
    return { success, isFollowing: false };
  });

  server.post("/v1/blocks/:id", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const targetUserId = ctx.params.id;
    const success = await socialService.blockUser(userId, targetUserId);
    return { success, isBlocked: true };
  });

  server.delete("/v1/blocks/:id", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const targetUserId = ctx.params.id;
    const success = await socialService.unblockUser(userId, targetUserId);
    return { success, isBlocked: false };
  });
}
