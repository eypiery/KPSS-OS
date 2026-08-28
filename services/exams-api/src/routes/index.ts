/**
 * @fileoverview Main route aggregator for Practice Exams API.
 */

import { HttpServer } from "@kpss/service-core";
import type { IExamsRepository } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerExamsRoutes } from "./exams.js";
import { registerInternalExamsRoutes } from "./internal-exams.js";

export function registerRoutes(
  server: HttpServer,
  environment: string,
  repository: IExamsRepository,
  serviceSecret?: string,
): void {
  registerHealthRoutes(server);
  registerMetaRoutes(server, environment);
  registerExamsRoutes(server, repository);
  registerInternalExamsRoutes(server, repository, serviceSecret);
}
