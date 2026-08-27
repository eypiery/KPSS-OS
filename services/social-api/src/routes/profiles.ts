/**
 * @fileoverview Profile routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { UpdateSocialProfileRequest } from "@kpss/contracts";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerProfileRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.get("/v1/profiles/:id", async (ctx: RequestContext) => {
    const viewerId = ctx.user?.sub ?? "";
    const targetUserId = ctx.params.id;
    return await socialService.getProfile(viewerId, targetUserId);
  });

  server.get("/v1/profiles/username/:username", async (ctx: RequestContext) => {
    const viewerId = ctx.user?.sub ?? "";
    const username = ctx.params.username;
    return await socialService.getProfileByUsername(viewerId, username);
  });

  server.put("/v1/profiles/me", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = (ctx.body ?? {}) as UpdateSocialProfileRequest;
    return await socialService.updateProfile(userId, body);
  });
}
