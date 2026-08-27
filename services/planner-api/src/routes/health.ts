/**
 * @fileoverview Health check routes for Planner Service.
 * Physical Isolation: /health/ready checks dedicated Planner PostgreSQL connectivity.
 */

import { HttpServer } from "@kpss/service-core";

export interface HealthRouteOptions {
  dbPing?: () => Promise<boolean>;
}

export function registerHealthRoutes(server: HttpServer, options?: HealthRouteOptions): void {
  server.get("/health", async () => {
    return {
      status: "ok",
      service: "planner-api",
      timestamp: new Date().toISOString(),
    };
  });

  server.get("/health/live", async () => {
    return { status: "alive" };
  });

  server.get("/health/ready", async () => {
    if (options?.dbPing) {
      const isDbHealthy = await options.dbPing();
      if (!isDbHealthy) {
        return new Response(
          JSON.stringify({ status: "not_ready", error: "Planner database unreachable" }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        );
      }
    }
    return { status: "ready" };
  });
}
