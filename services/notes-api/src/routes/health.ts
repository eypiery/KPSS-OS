/**
 * @fileoverview Health check routes for Notes service.
 */

import { HttpServer } from "@kpss/service-core";

export function registerHealthRoutes(server: HttpServer): void {
  server.get("/health", async () => {
    return {
      status: "ok",
      service: "notes-api",
      timestamp: new Date().toISOString(),
    };
  });

  server.get("/health/live", async () => {
    return { status: "alive" };
  });

  server.get("/health/ready", async () => {
    return { status: "ready" };
  });
}
