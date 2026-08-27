/**
 * @fileoverview Application factory for Game API server.
 */

import { HttpServer, HealthCheckManager, createLogger, type StructuredLogger } from "@kpss/service-core";
import { type GameApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";

export interface GameAppInstance {
  server: HttpServer;
  config: GameApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  logger: StructuredLogger;
}

export function createGameApp(customConfig?: Partial<GameApiConfig>): GameAppInstance {
  const config: GameApiConfig = {
    ...loadConfig(),
    ...customConfig,
  };

  const startTime = Date.now();
  const logger = createLogger(config.serviceName, { env: config.environment });
  const server = new HttpServer({ serviceName: config.serviceName, logger });
  const healthManager = new HealthCheckManager();

  registerRoutes(server, config, startTime, healthManager);

  return {
    server,
    config,
    startTime,
    healthManager,
    logger,
  };
}
