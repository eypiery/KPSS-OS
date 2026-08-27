/**
 * @fileoverview Moderation and Report routes for standalone Social API service.
 */

import { requireAuthenticatedUser, type RequestContext, type HttpServer } from "@kpss/service-core";
import type { ReportSocialContentRequest } from "@kpss/contracts";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerReportRoutes(
  server: HttpServer,
  socialService: StandaloneSocialService
): void {
  server.post("/v1/reports", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = (ctx.body ?? {}) as ReportSocialContentRequest;
    return await socialService.reportContent(userId, body);
  });
}
