/**
 * @fileoverview Health check routes for standalone Social API service.
 *
 * W11-S (D-W11-6): outside production the in-memory persistence fallback is reported truthfully on the EXISTING
 * readiness route as a component entry `checks.persistenceMode = { status: "not_configured", message:
 * "in-memory-persistence" }`, added after `getReady` returns. The top-level status (and HTTP 200) is unchanged:
 * `HealthCheckManager` never produces `degraded`, and every non-`ok` status maps to 503. Injected repositories add no
 * entry.
 */

import type { HealthCheckManager, RequestContext } from "@kpss/service-core";

/** Which dev fallbacks the app factory activated itself (never set for injected repositories). */
export interface SocialFallbackReport {
  inMemoryPersistence: boolean;
}

export function registerHealthRoutes(
  router: { get: (path: string, handler: (ctx: RequestContext) => unknown) => void },
  healthManager: HealthCheckManager,
  serviceName: string,
  startTime: number,
  fallbacks: SocialFallbackReport = { inMemoryPersistence: false }
): void {
  router.get("/health/live", () => {
    return healthManager.getLive(serviceName, startTime);
  });

  router.get("/health/ready", async (ctx: RequestContext) => {
    const ready = await healthManager.getReady(serviceName, startTime);
    if (fallbacks.inMemoryPersistence) {
      ready.checks = {
        ...(ready.checks ?? {}),
        persistenceMode: { status: "not_configured", message: "in-memory-persistence" },
      };
    }
    if (ready.status !== "ok") {
      ctx.res.statusCode = 503;
    }
    return ready;
  });
}
