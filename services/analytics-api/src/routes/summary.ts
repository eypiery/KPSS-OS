/**
 * @fileoverview Summary REST route (/v1/summary).
 */

import type { AnalyticsSummaryDto } from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IAnalyticsReader } from "../domain/types.js";

export function registerSummaryRoutes(server: HttpServer, reader: IAnalyticsReader): void {
  server.get("/v1/summary", async (ctx: RequestContext): Promise<AnalyticsSummaryDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const authHeader = ctx.req.headers.authorization;
    return reader.getSummary(userId, authHeader);
  });
}
