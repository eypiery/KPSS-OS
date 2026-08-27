/**
 * @fileoverview Health check endpoints for Progress Service.
 */

import type { HealthCheckManager, RequestContext, HttpServer } from "@kpss/service-core";

export function registerHealthRoutes(
  server: HttpServer,
  healthManager: HealthCheckManager,
  serviceName: string,
  startTime: number,
): void {
  server.get("/health/live", () => {
    return healthManager.getLive(serviceName, startTime);
  });

  server.get("/health/ready", async (ctx: RequestContext) => {
    const ready = await healthManager.getReady(serviceName, startTime);
    if (ready.status !== "ok") {
      ctx.res.statusCode = 503;
    }
    return ready;
  });
}
