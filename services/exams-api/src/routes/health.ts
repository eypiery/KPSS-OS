/**
 * @fileoverview Health check routes for Practice Exams service.
 *
 * Liveness (`/health`, `/health/live`) is process-only — always 200, no DB.
 * Readiness (`/health/ready`) consults the SAME HealthCheckManager instance in
 * which app.ts registered the Exams database (or in-memory repository) check, so
 * it reports the truthful dependency state — never a hard-coded "ready".
 * Canonical pattern, identical to progress-api / ai-api / social-api / game-api.
 */

import type { HealthCheckManager, RequestContext, HttpServer } from "@kpss/service-core";

export function registerHealthRoutes(
  server: HttpServer,
  healthManager: HealthCheckManager,
  serviceName: string,
  startTime: number,
): void {
  // Liveness — process is up; no dependency is consulted.
  server.get("/health", async () => {
    return {
      status: "ok",
      service: "exams-api",
      timestamp: new Date().toISOString(),
    };
  });

  server.get("/health/live", async () => {
    return { status: "alive" };
  });

  // Readiness — truthful: the registered Exams DB check decides.
  //   DB reachable            -> HTTP 200, status "ok"
  //   DB check fails / throws -> HTTP 503, status "unhealthy"
  //   no check registered     -> HTTP 503, status "ok" + checks.database "not_configured"
  //                              (never "ready" — upstreams and the G3 parser reject it)
  server.get("/health/ready", async (ctx: RequestContext) => {
    const ready = await healthManager.getReady(serviceName, startTime);
    const componentsHealthy = Object.values(ready.checks ?? {}).every((c) => c.status === "ok");
    if (ready.status !== "ok" || !componentsHealthy) {
      ctx.res.statusCode = 503;
    }
    return ready;
  });
}
