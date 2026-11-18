/**
 * @fileoverview W11-S moderation routes for standalone Social API service (D-W11-4).
 *
 * Authz = a Social-owned `social_moderators` row only (no central authz table, no Core profile flag, no Account
 * role). The role is granted / revoked only by the local operator CLI (`src/cli/moderator.ts`). HTTP routes only;
 * there is no moderation UI (`W11-OWN-2`).
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerModerationRoutes(server: HttpServer, socialService: StandaloneSocialService): void {
  server.get("/v1/moderation/reports", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const limit = ctx.query.limit ? parseInt(ctx.query.limit, 10) : undefined;
    return await socialService.listReports(userId, ctx.query.status, Number.isNaN(limit) ? undefined : limit);
  });

  server.post("/v1/moderation/reports/:id/resolve", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = (ctx.body ?? {}) as { action?: unknown };
    return await socialService.resolveReport(userId, ctx.params.id, body.action);
  });
}
