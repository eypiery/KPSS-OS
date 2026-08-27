/**
 * @fileoverview Learning insights REST route (/v1/insights).
 */

import type { LearningInsightsResponse } from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IAnalyticsReader } from "../domain/types.js";

export function registerInsightRoutes(server: HttpServer, reader: IAnalyticsReader): void {
  server.get("/v1/insights", async (ctx: RequestContext): Promise<LearningInsightsResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const authHeader = ctx.req.headers.authorization;
    return reader.getInsights(userId, authHeader);
  });
}
