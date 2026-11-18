/**
 * @fileoverview Application factory for Progress API server.
 */

import type postgres from "postgres";
import type { TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createAuthMiddleware,
  createRedMetricsMiddleware,
  type RedMetricsRegistry,
  SupabaseTokenVerifier,
  type StructuredLogger,
} from "@kpss/service-core";
import { type ProgressApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { createInMemoryProgressRepositories } from "./adapters/in-memory-progress-repository.js";
import { createPostgresProgressRepositories } from "./adapters/postgres-progress-repository.js";
import { createLearningBaselineSource } from "./adapters/learning-baseline-source.js";
import { createProgressDbClient, checkProgressDbHealth } from "./db/client.js";
import type { ProgressRepositories } from "./domain/types.js";

export interface ProgressAppOptions {
  config?: Partial<ProgressApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  dbClient?: postgres.Sql;
  repositories?: ProgressRepositories;
  metricsRegistry?: RedMetricsRegistry;
}

export interface ProgressAppInstance {
  server: HttpServer;
  config: ProgressApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  dbClient?: postgres.Sql;
  repositories: ProgressRepositories;
  close: () => Promise<void>;
}

export function createProgressApp(
  options?: ProgressAppOptions | Partial<ProgressApiConfig>,
): ProgressAppInstance {
  let customConfig: Partial<ProgressApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customDbClient: postgres.Sql | undefined;
  let customRepos: ProgressRepositories | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "dbClient" in options ||
      "repositories" in options ||
      "metricsRegistry" in options
    ) {
      const opts = options as ProgressAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customDbClient = opts.dbClient;
      customRepos = opts.repositories;
      customMetricsRegistry = opts.metricsRegistry;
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

  let dbClient: postgres.Sql | undefined = customDbClient;
  let ownDbClient = false;

  if (!dbClient && config.databaseUrl) {
    dbClient = createProgressDbClient(config.databaseUrl);
    ownDbClient = true;
  }

  let repositories: ProgressRepositories;
  if (customRepos) {
    repositories = customRepos;
  } else if (dbClient) {
    repositories = { ...createPostgresProgressRepositories(dbClient), learningBaseline: createLearningBaselineSource(dbClient) };
  } else {
    repositories = createInMemoryProgressRepositories();
  }

  // Register persistence readiness check
  if (dbClient) {
    const activeDb = dbClient;
    healthManager.registerCheck("persistence", async () => {
      const health = await checkProgressDbHealth(activeDb);
      return {
        ok: health.ok,
        message: health.ok
          ? "Progress PostgreSQL persistence is healthy"
          : (health.error ?? "Progress DB unreachable"),
      };
    });
  } else {
    healthManager.registerCheck("persistence", async () => {
      return {
        ok: true,
        message: "Progress in-memory test persistence is ready",
      };
    });
  }

  // Attach RED metrics middleware
  server.use(createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }));

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager, repositories);

  const close = async (): Promise<void> => {
    await server.close();
    if (ownDbClient && dbClient) {
      await dbClient.end({ timeout: 1 });
    }
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
    dbClient,
    repositories,
    close,
  };
}
