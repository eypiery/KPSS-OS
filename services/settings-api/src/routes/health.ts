/**
 * @fileoverview Health check routes for the Settings Service.
 *
 * SETTINGS-CUTOVER-A — `/health/ready` performs a real Settings DB ping; it
 * fails when persistence is unavailable so upstreams never route to a service
 * that cannot read/write settings.
 */

import type postgres from "postgres";
import { HttpServer } from "@kpss/service-core";
import { pingSettingsDb } from "../db/client.js";

export function registerHealthRoutes(server: HttpServer, dbClient?: postgres.Sql): void {
  server.get("/health", async () => {
    return {
      status: "ok",
      service: "settings-api",
      timestamp: new Date().toISOString(),
    };
  });

  server.get("/health/live", async () => {
    return { status: "alive" };
  });

  server.get("/health/ready", async (ctx) => {
    if (dbClient) {
      const ok = await pingSettingsDb(dbClient);
      if (!ok) {
        ctx.res.statusCode = 503;
        return { status: "unavailable", reason: "settings database unreachable" };
      }
    }
    return { status: "ready" };
  });
}
