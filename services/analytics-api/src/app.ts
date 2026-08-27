/**
 * @fileoverview Application factory for Standalone Analytics API server.
 */

import type { TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createAuthMiddleware,
  SupabaseTokenVerifier,
  type StructuredLogger,
} from "@kpss/service-core";
import { type AnalyticsServiceConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { createInMemoryAnalyticsEngine } from "./adapters/in-memory-analytics-adapter.js";
import { createProgressHttpAnalyticsAdapter } from "./adapters/progress-read-adapter.js";
import type { IAnalyticsReader } from "./domain/types.js";

export interface AnalyticsAppOptions {
  config?: Partial<AnalyticsServiceConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  reader?: IAnalyticsReader;
}

export interface AnalyticsAppInstance {
  server: HttpServer;
  config: AnalyticsServiceConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  reader: IAnalyticsReader;
  close: () => Promise<void>;
}

export function createAnalyticsApp(
  options?: AnalyticsAppOptions | Partial<AnalyticsServiceConfig>,
): AnalyticsAppInstance {
  let customConfig: Partial<AnalyticsServiceConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customReader: IAnalyticsReader | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "reader" in options
    ) {
      const opts = options as AnalyticsAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customReader = opts.reader;
    } else {
      customConfig = options as Partial<AnalyticsServiceConfig>;
    }
  }

  const config: AnalyticsServiceConfig = {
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
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    });

  let reader: IAnalyticsReader;
  if (customReader) {
    reader = customReader;
  } else if (config.environment === "test") {
    reader = createInMemoryAnalyticsEngine();
  } else {
    reader = createProgressHttpAnalyticsAdapter({
      progressApiBaseUrl: config.progressApiBaseUrl,
    });
  }

  healthManager.registerCheck("read_engine", async () => {
    return {
      ok: true,
      message: "Analytics read engine is active",
    };
  });

  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config.environment, reader);

  const close = async (): Promise<void> => {
    await server.close();
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
    reader,
    close,
  };
}
