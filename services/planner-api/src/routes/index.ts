/**
 * @fileoverview Route registration orchestrator for Planner API.
 */

import { HttpServer, createServiceAuthPolicy } from "@kpss/service-core";
import type { PlannerServiceConfig } from "../config.js";
import type { IPlannerClock } from "../domain/clock.js";
import type {
  IPlannerCurriculumProvider,
  IPlannerProgressProvider,
  IPlannerRepository,
  IPlannerSettingsProvider,
} from "../domain/types.js";
import { registerHealthRoutes, type HealthRouteOptions } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerPlannerRoutes } from "./planner.js";

export function registerRoutes(
  server: HttpServer,
  config: PlannerServiceConfig,
  repository: IPlannerRepository,
  clock: IPlannerClock,
  curriculumProvider: IPlannerCurriculumProvider,
  settingsProvider: IPlannerSettingsProvider,
  progressProvider: IPlannerProgressProvider,
  startTime: number,
  healthOptions?: HealthRouteOptions,
): void {
  registerHealthRoutes(server, healthOptions);
  registerMetaRoutes(server, config, startTime);
  registerPlannerRoutes(
    server,
    repository,
    clock,
    curriculumProvider,
    settingsProvider,
    progressProvider,
    createServiceAuthPolicy({
      registryJson: config.serviceAuthCallersJson,
      legacySecret: config.serviceSecret,
      configName: "PLANNER_SERVICE_AUTH_CALLERS_JSON",
    }),
  );
}
