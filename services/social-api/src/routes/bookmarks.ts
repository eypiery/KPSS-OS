/**
 * @fileoverview Bookmark routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerBookmarkRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.post("/v1/posts/:id/bookmarks", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const postId = ctx.params.id;
    const success = await socialService.bookmarkPost(userId, postId);
    return { success, isBookmarked: true };
  });

  server.delete("/v1/posts/:id/bookmarks", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const postId = ctx.params.id;
    const success = await socialService.unbookmarkPost(userId, postId);
    return { success, isBookmarked: false };
  });
}
