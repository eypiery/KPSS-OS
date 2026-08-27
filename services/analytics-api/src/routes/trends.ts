/**
 * @fileoverview Trend metrics and heatmap REST route (/v1/trends).
 */

import type { TrendMetricsDto } from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IAnalyticsReader } from "../domain/types.js";

export function registerTrendRoutes(server: HttpServer, reader: IAnalyticsReader): void {
  server.get("/v1/trends", async (ctx: RequestContext): Promise<TrendMetricsDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const authHeader = ctx.req.headers.authorization;
    return reader.getTrends(userId, authHeader);
  });
}
