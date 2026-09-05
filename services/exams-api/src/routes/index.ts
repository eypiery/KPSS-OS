/**
 * @fileoverview Main route aggregator for Practice Exams API.
 */

import { HealthCheckManager, HttpServer } from "@kpss/service-core";
import type { IExamsRepository } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerExamsRoutes } from "./exams.js";
import { registerInternalExamsRoutes } from "./internal-exams.js";

export function registerRoutes(
  server: HttpServer,
  environment: string,
  repository: IExamsRepository,
  healthManager: HealthCheckManager,
  serviceName: string,
  startTime: number,
  serviceSecret?: string,
): void {
  registerHealthRoutes(server, healthManager, serviceName, startTime);
  registerMetaRoutes(server, environment);
  registerExamsRoutes(server, repository);
  registerInternalExamsRoutes(server, repository, serviceSecret);
}
