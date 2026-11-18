/**
 * @fileoverview Route registration for the Notifications API (W11-N): health + meta only.
 */

import type { HealthCheckManager, HttpServer } from "@kpss/service-core";
import type { NotificationsApiConfig } from "../app-config.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";

export function registerRoutes(
  server: HttpServer,
  config: NotificationsApiConfig,
  startTime: number,
  healthManager: HealthCheckManager
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime);
  registerMetaRoutes(server, config, startTime);
}
