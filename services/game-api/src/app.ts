/**
 * @fileoverview Application factory for Game API server.
 */

import { type TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createAuthMiddleware,
  SupabaseTokenVerifier,
  type StructuredLogger,
} from "@kpss/service-core";
import { type GameApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";

export interface GameAppOptions {
  config?: Partial<GameApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
}

export interface GameAppInstance {
  server: HttpServer;
  config: GameApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
}

export function createGameApp(options?: GameAppOptions | Partial<GameApiConfig>): GameAppInstance {
  let customConfig: Partial<GameApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;

  if (options) {
    if ("config" in options || "verifier" in options || "logger" in options) {
      const opts = options as GameAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
    } else {
      customConfig = options as Partial<GameApiConfig>;
    }
  }

  const config: GameApiConfig = {
    ...loadConfig(),
    ...customConfig,
  };

  const startTime = Date.now();
  const logger = customLogger ?? createLogger(config.serviceName, { env: config.environment });
  const server = new HttpServer({ serviceName: config.serviceName, logger });
  const healthManager = new HealthCheckManager();

  const verifier: TokenVerifier =
    customVerifier ??
    new SupabaseTokenVerifier({
      supabaseUrl: config.supabaseUrl,
      supabaseAnonKey: config.supabaseAnonKey,
    });

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager);

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
  };
}
