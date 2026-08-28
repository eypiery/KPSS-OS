/**
 * @fileoverview Health check routes for the Analytics service.
 *
 * INSIGHTS-CUTOVER-A — `/health/ready` performs a real Analytics DB ping; it
 * fails when persistence is unavailable so upstreams never route to a service
 * that cannot read/write the insights table.
 */

import type postgres from "postgres";
import { HttpServer } from "@kpss/service-core";
import { pingAnalyticsDb } from "../db/client.js";

export function registerHealthRoutes(server: HttpServer, dbClient?: postgres.Sql): void {
  server.get("/health", async () => {
    return {
      status: "ok",
      service: "analytics-api",
      timestamp: new Date().toISOString(),
    };
  });

  server.get("/health/live", async () => {
    return { status: "alive" };
  });

  server.get("/health/ready", async (ctx) => {
    if (!dbClient) {
      ctx.res.statusCode = 503;
      return { status: "unavailable", reason: "analytics database not configured" };
    }
    const ok = await pingAnalyticsDb(dbClient);
    if (!ok) {
      ctx.res.statusCode = 503;
      return { status: "unavailable", reason: "analytics database unreachable" };
    }
    return { status: "ready" };
  });
}
