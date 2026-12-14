/**
 * @fileoverview Main router registration for Game API.
 */

import { HealthCheckManager, type HttpServer } from "@kpss/service-core";
import { registerHealthRoutes, type GameFallbackReport } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerSessionRoutes } from "./session.js";
import { registerSessionApiRoutes } from "./sessions.js";
import { registerInternalFinalizeRoutes } from "./internal-finalize.js";
import { registerInternalReserveRoutes } from "./internal-reserve.js";
import type { GameApiConfig } from "../config.js";
import type { GameDomainService } from "../domain/game-service.js";

export function registerRoutes(
  server: HttpServer,
  config: GameApiConfig,
  startTime: number,
  healthManager: HealthCheckManager,
  gameService: GameDomainService,
  fallbacks: GameFallbackReport = { mockQuestions: false }
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime, fallbacks);
  registerMetaRoutes(server, config, startTime);
  registerSessionRoutes(server);
  registerSessionApiRoutes(server, gameService);
  registerInternalFinalizeRoutes(server, config, gameService);
  registerInternalReserveRoutes(server, config, gameService);
}
