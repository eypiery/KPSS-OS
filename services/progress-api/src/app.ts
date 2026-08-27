/**
 * @fileoverview Application factory for Progress API server.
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
import { type ProgressApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { createInMemoryProgressRepositories } from "./adapters/in-memory-progress-repository.js";
import type { ProgressRepositories } from "./domain/types.js";

export interface ProgressAppOptions {
  config?: Partial<ProgressApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  repositories?: ProgressRepositories;
}

export interface ProgressAppInstance {
  server: HttpServer;
  config: ProgressApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  repositories: ProgressRepositories;
  close: () => Promise<void>;
}

export function createProgressApp(
  options?: ProgressAppOptions | Partial<ProgressApiConfig>,
): ProgressAppInstance {
  let customConfig: Partial<ProgressApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customRepos: ProgressRepositories | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "repositories" in options
    ) {
      const opts = options as ProgressAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customRepos = opts.repositories;
    } else {
      customConfig = options as Partial<ProgressApiConfig>;
    }
  }

  const config: ProgressApiConfig = {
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

  // Repository layer: in-memory by default (no Progress DB in this phase).
  // TEMPORARY CORE PROGRESS PERSISTENCE ADAPTER will be wired later if
  // PROGRESS_DATABASE_URL or DATABASE_URL is set and adapter seam is needed.
  const repositories: ProgressRepositories = customRepos ?? createInMemoryProgressRepositories();

  // Register in-memory persistence readiness check
  healthManager.registerCheck("persistence", async () => {
    return {
      ok: true,
      message: "Progress in-memory persistence is ready",
    };
  });

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager, repositories);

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
    repositories,
    close,
  };
}
