/**
 * @fileoverview Service Health & Readiness model.
 * Live: Process is alive (no DB required).
 * Ready: Service dependencies are ready (truthful reporting, no faking).
 */

import type { GameHealthResponse, ComponentHealthCheck, HealthStatus } from "@kpss/contracts";

export type HealthCheckFn = () => Promise<{ ok: boolean; message?: string }>;

export class HealthCheckManager {
  private readonly checks: Map<string, HealthCheckFn> = new Map();

  /**
   * Registers a dependency check (e.g. database connection, message broker).
   */
  public registerCheck(name: string, checkFn: HealthCheckFn): void {
    this.checks.set(name, checkFn);
  }

  /**
   * Evaluates process liveness.
   * Does NOT require database or external dependencies.
   */
  public getLive(serviceName: string, startTime: number): GameHealthResponse {
    const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);
    return {
      status: "ok",
      service: serviceName,
      timestamp: new Date().toISOString(),
      uptimeSeconds,
    };
  }

  /**
   * Evaluates service readiness with truthful dependency checks.
   */
  public async getReady(serviceName: string, startTime: number): Promise<GameHealthResponse> {
    const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);
    const checksResult: Record<string, ComponentHealthCheck> = {};

    if (this.checks.size === 0) {
      return {
        status: "ok",
        service: serviceName,
        timestamp: new Date().toISOString(),
        uptimeSeconds,
        checks: {
          database: {
            status: "not_configured",
            message: "No database dependencies registered for this service",
          },
        },
      };
    }

    let allOk = true;

    for (const [name, checkFn] of this.checks.entries()) {
      const start = performance.now();
      try {
        const result = await checkFn();
        const latencyMs = Math.round(performance.now() - start);
        if (result.ok) {
          checksResult[name] = {
            status: "ok",
            latencyMs,
            message: result.message,
          };
        } else {
          allOk = false;
          checksResult[name] = {
            status: "failed",
            latencyMs,
            message: result.message ?? "Check failed",
          };
        }
      } catch (err) {
        allOk = false;
        const latencyMs = Math.round(performance.now() - start);
        checksResult[name] = {
          status: "failed",
          latencyMs,
          message: err instanceof Error ? err.message : String(err),
        };
      }
    }

    const overallStatus: HealthStatus = allOk ? "ok" : "unhealthy";

    return {
      status: overallStatus,
      service: serviceName,
      timestamp: new Date().toISOString(),
      uptimeSeconds,
      checks: checksResult,
    };
  }
}
