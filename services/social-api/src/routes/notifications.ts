/**
 * @fileoverview Notification routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerNotificationRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.get("/v1/notifications", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const limit = ctx.query.limit ? parseInt(ctx.query.limit, 10) : undefined;
    return await socialService.getNotifications(userId, limit);
  });

  server.post("/v1/notifications/:id/read", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const notificationId = ctx.params.id;
    const success = await socialService.markNotificationRead(userId, notificationId);
    return { success };
  });
}
