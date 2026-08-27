/**
 * @fileoverview Health check routes for Game API.
 * /health/live - Liveness probe (process is running; no DB required)
 * /health/ready - Readiness probe (checks registered dependencies truthfully)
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

  router.get("/health/ready", async () => {
    return await healthManager.getReady(serviceName, startTime);
  });
}
