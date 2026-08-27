/**
 * @fileoverview Route registration orchestrator for Settings API.
 */

import { HttpServer } from "@kpss/service-core";
import type { SettingsApiConfig } from "../config.js";
import type { ISettingsRepository } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerSettingsRoutes } from "./settings.js";

export function registerRoutes(
  server: HttpServer,
  config: SettingsApiConfig,
  repo: ISettingsRepository,
  startTime: number,
): void {
  registerHealthRoutes(server);
  registerMetaRoutes(server, config, startTime);
  registerSettingsRoutes(server, repo);
}
