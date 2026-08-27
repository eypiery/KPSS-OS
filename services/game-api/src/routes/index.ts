/**
 * @fileoverview Main router registration for Game API.
 */

import { HealthCheckManager, type HttpServer } from "@kpss/service-core";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerSessionRoutes } from "./session.js";
import type { GameApiConfig } from "../config.js";

export function registerRoutes(
  server: HttpServer,
  config: GameApiConfig,
  startTime: number,
  healthManager: HealthCheckManager
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime);
  registerMetaRoutes(server, config, startTime);
  registerSessionRoutes(server);
}
