/**
 * @fileoverview Main router registration for Content Service.
 */

import { HealthCheckManager, HttpServer } from "@kpss/service-core";
import type { ContentApiConfig } from "../config.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerContentRoutes } from "./content.js";
import { registerInternalGameRoutes } from "./internal-game.js";

export function registerRoutes(
  server: HttpServer,
  config: ContentApiConfig,
  startTime: number,
  healthManager: HealthCheckManager,
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime);
  registerMetaRoutes(server, config, startTime);
  registerContentRoutes(server);
  registerInternalGameRoutes(server, config);
}
