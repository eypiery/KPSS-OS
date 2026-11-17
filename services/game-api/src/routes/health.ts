/**
 * @fileoverview Health check routes for Game API.
 * /health/live - Liveness probe (process is running; no DB required)
 * /health/ready - Readiness probe (checks registered dependencies truthfully; returns 503 if unhealthy)
 *
 * W11-G (D-W11-6): outside production the mock-question fallback is reported truthfully on the EXISTING readiness
 * route as a component entry `checks.questions = { status: "not_configured", message: "mock-questions" }`, added
 * after `getReady` returns. The top-level status (and HTTP 200) is unchanged: `HealthCheckManager` never produces
 * `degraded`, and every non-`ok` status maps to 503. An injected question provider adds no entry.
 */

import type { HealthCheckManager, RequestContext } from "@kpss/service-core";

/** Which dev fallbacks the app factory activated itself (never set for an injected test double). */
export interface GameFallbackReport {
  mockQuestions: boolean;
}

export function registerHealthRoutes(
  router: { get: (path: string, handler: (ctx: RequestContext) => unknown) => void },
  healthManager: HealthCheckManager,
  serviceName: string,
  startTime: number,
  fallbacks: GameFallbackReport = { mockQuestions: false }
): void {
  router.get("/health/live", () => {
    return healthManager.getLive(serviceName, startTime);
  });

  router.get("/health/ready", async (ctx: RequestContext) => {
    const ready = await healthManager.getReady(serviceName, startTime);
    if (fallbacks.mockQuestions) {
      ready.checks = {
        ...(ready.checks ?? {}),
        questions: { status: "not_configured", message: "mock-questions" },
      };
    }
    if (ready.status !== "ok") {
      ctx.res.statusCode = 503;
    }
    return ready;
  });
}
