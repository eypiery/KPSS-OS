/**
 * @fileoverview Post routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { CreateSocialPostRequest } from "@kpss/contracts";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerPostRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.post("/v1/posts", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = (ctx.body ?? {}) as CreateSocialPostRequest;
    return await socialService.createPost(userId, body);
  });

  server.get("/v1/posts/:id", async (ctx: RequestContext) => {
    const viewerId = ctx.user?.sub ?? "";
    const postId = ctx.params.id;
    return await socialService.getPost(viewerId, postId);
  });

  server.delete("/v1/posts/:id", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const postId = ctx.params.id;
    const success = await socialService.deletePost(userId, postId);
    return { success };
  });
}
