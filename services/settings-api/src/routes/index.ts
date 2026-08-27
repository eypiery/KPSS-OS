/**
 * @fileoverview Route registration orchestrator for Settings API.
 *
 * SETTINGS-CUTOVER-A — passes dbClient to health for real DB ping,
 * config + repo to internal routes for service-auth + refresh operations.
 */

import type postgres from "postgres";
import { HttpServer } from "@kpss/service-core";
import type { SettingsApiConfig } from "../config.js";
import type { ISettingsRepository } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerSettingsRoutes } from "./settings.js";
import { registerInternalRoutes } from "./internal.js";

export function registerRoutes(
  server: HttpServer,
  config: SettingsApiConfig,
  repo: ISettingsRepository,
  startTime: number,
  dbClient?: postgres.Sql,
): void {
  registerHealthRoutes(server, dbClient);
  registerMetaRoutes(server, config, startTime);
  registerSettingsRoutes(server, repo);
  registerInternalRoutes(server, config, repo);
}
