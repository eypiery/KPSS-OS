/**
 * @fileoverview Health routes for the Notifications API (W11-N): `/health/live` (process only) and `/health/ready`
 * (truthful dependency checks; HTTP 503 for any status other than `ok`). With no database configured (allowed outside
 * production only) no check is registered and `HealthCheckManager` reports `checks.database = not_configured`.
 */

import type { HealthCheckManager, RequestContext } from "@kpss/service-core";

export function registerHealthRoutes(
  router: { get: (path: string, handler: (ctx: RequestContext) => unknown) => void },
  healthManager: HealthCheckManager,
  serviceName: string,
  startTime: number
): void {
  router.get("/health/live", () => healthManager.getLive(serviceName, startTime));

  router.get("/health/ready", async (ctx: RequestContext) => {
    const ready = await healthManager.getReady(serviceName, startTime);
    if (ready.status !== "ok") {
      ctx.res.statusCode = 503;
    }
    return ready;
  });
}
