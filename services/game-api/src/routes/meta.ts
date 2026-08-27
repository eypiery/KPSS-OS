/**
 * @fileoverview Versioned metadata endpoint for Game API.
 * /v1/meta
 */

import type { GameMetaDto } from "@kpss/contracts";
import type { RequestContext } from "@kpss/service-core";
import type { GameApiConfig } from "../config.js";

export function registerMetaRoutes(
  router: { get: (path: string, handler: (ctx: RequestContext) => unknown) => void },
  config: GameApiConfig,
  startTime: number
): void {
  router.get("/v1/meta", (): GameMetaDto => {
    const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);
    return {
      service: config.serviceName,
      version: "0.1.0",
      environment: config.environment,
      uptimeSeconds,
      timestamp: new Date().toISOString(),
    };
  });
}
