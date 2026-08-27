/**
 * @fileoverview Feed routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerFeedRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.get("/v1/feed", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const limit = ctx.query.limit ? parseInt(ctx.query.limit, 10) : undefined;
    const cursor = ctx.query.cursor;
    return await socialService.getTimelineFeed(userId, cursor, limit);
  });

  server.get("/v1/feed/discovery", async (ctx: RequestContext) => {
    const userId = ctx.user?.sub ?? "";
    const limit = ctx.query.limit ? parseInt(ctx.query.limit, 10) : undefined;
    const cursor = ctx.query.cursor;
    return await socialService.getDiscoveryFeed(userId, cursor, limit);
  });

  server.get("/v1/feed/users/:id", async (ctx: RequestContext) => {
    const viewerId = ctx.user?.sub ?? "";
    const authorId = ctx.params.id;
    const limit = ctx.query.limit ? parseInt(ctx.query.limit, 10) : undefined;
    const cursor = ctx.query.cursor;
    return await socialService.getUserPosts(viewerId, authorId, cursor, limit);
  });
}
