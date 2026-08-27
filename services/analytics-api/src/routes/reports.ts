/**
 * @fileoverview Reports read-model REST routes (/v1/reports).
 */

import type { PhaseReportMetricsDto, WeeklyReportMetricsDto } from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IAnalyticsReader } from "../domain/types.js";

export function registerReportRoutes(server: HttpServer, reader: IAnalyticsReader): void {
  server.get("/v1/reports/weekly", async (ctx: RequestContext): Promise<WeeklyReportMetricsDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const authHeader = ctx.req.headers.authorization;
    const isoHafta = ctx.query?.isoHafta || "";
    const startDate = ctx.query?.startDate || "";
    const endDate = ctx.query?.endDate || "";

    return reader.getWeeklyReportMetrics(userId, { isoHafta, startDate, endDate }, authHeader);
  });

  server.get("/v1/reports/phase", async (ctx: RequestContext): Promise<PhaseReportMetricsDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const authHeader = ctx.req.headers.authorization;
    const faz = ctx.query?.faz || "";
    const startDate = ctx.query?.startDate || "";
    const endDate = ctx.query?.endDate || "";

    return reader.getPhaseReportMetrics(userId, { faz, startDate, endDate }, authHeader);
  });
}
