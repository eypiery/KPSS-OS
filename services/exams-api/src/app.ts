/**
 * @fileoverview Application factory for Standalone Practice Exams API server.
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
import { type ExamsServiceConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { createInMemoryExamsRepository } from "./adapters/in-memory-exams-adapter.js";
import { createTemporaryCoreExamsAdapter } from "./adapters/temporary-core-exams-adapter.js";
import type { IExamsRepository } from "./domain/types.js";

export interface ExamsAppOptions {
  config?: Partial<ExamsServiceConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  repository?: IExamsRepository;
}

export interface ExamsAppInstance {
  server: HttpServer;
  config: ExamsServiceConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  repository: IExamsRepository;
  close: () => Promise<void>;
}

export function createExamsApp(
  options?: ExamsAppOptions | Partial<ExamsServiceConfig>,
): ExamsAppInstance {
  let customConfig: Partial<ExamsServiceConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customRepository: IExamsRepository | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "repository" in options
    ) {
      const opts = options as ExamsAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customRepository = opts.repository;
    } else {
      customConfig = options as Partial<ExamsServiceConfig>;
    }
  }

  const config: ExamsServiceConfig = {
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

  let repository: IExamsRepository;
  if (customRepository) {
    repository = customRepository;
  } else if (config.environment === "test") {
    repository = createInMemoryExamsRepository();
  } else {
    repository = createTemporaryCoreExamsAdapter();
  }

  healthManager.registerCheck("exams_repository", async () => {
    return {
      ok: true,
      message: "Exams repository is active",
    };
  });

  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config.environment, repository);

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
    repository,
    close,
  };
}
