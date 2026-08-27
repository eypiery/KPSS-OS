/**
 * @fileoverview Health check routes for Game API.
 * /health/live - Liveness probe (process is running; no DB required)
 * /health/ready - Readiness probe (checks registered dependencies truthfully; returns 503 if unhealthy)
 */

import type { HealthCheckManager, RequestContext } from "@kpss/service-core";

export function registerHealthRoutes(
  router: { get: (path: string, handler: (ctx: RequestContext) => unknown) => void },
  healthManager: HealthCheckManager,
  serviceName: string,
  startTime: number
): void {
  router.get("/health/live", () => {
    return healthManager.getLive(serviceName, startTime);
  });

  router.get("/health/ready", async (ctx: RequestContext) => {
    const ready = await healthManager.getReady(serviceName, startTime);
    if (ready.status !== "ok") {
      ctx.res.statusCode = 503;
    }
    return ready;
  });
}
