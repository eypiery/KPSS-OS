/**
 * @fileoverview Main route aggregator for Notes API.
 */

import { HttpServer } from "@kpss/service-core";
import type { INotesRepository } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerNotesRoutes } from "./notes.js";

export function registerRoutes(
  server: HttpServer,
  environment: string,
  repository: INotesRepository,
): void {
  registerHealthRoutes(server);
  registerMetaRoutes(server, environment);
  registerNotesRoutes(server, repository);
}
