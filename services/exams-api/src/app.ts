/**
 * @fileoverview Application factory for Standalone Practice Exams API server.
 * Physical Isolation: Initializes PostgresExamsRepository with dedicated EXAMS_DATABASE_URL.
 */

import type postgres from "postgres";
import type { TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createAuthMiddleware,
  createRedMetricsMiddleware,
  createServiceAuthPolicy,
  type RedMetricsRegistry,
  SupabaseTokenVerifier,
  type StructuredLogger,
} from "@kpss/service-core";
import { type ExamsServiceConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { createInMemoryExamsRepository } from "./adapters/in-memory-exams-adapter.js";
import { createPostgresExamsRepository } from "./adapters/postgres-exams-repository.js";
import { checkExamsDbHealth, createExamsDbClient } from "./db/client.js";
import type { IExamsRepository } from "./domain/types.js";

export interface ExamsAppOptions {
  config?: Partial<ExamsServiceConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  repository?: IExamsRepository;
  sql?: postgres.Sql;
  metricsRegistry?: RedMetricsRegistry;
}

export interface ExamsAppInstance {
  server: HttpServer;
  config: ExamsServiceConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  repository: IExamsRepository;
  sql?: postgres.Sql;
  close: () => Promise<void>;
}

export function createExamsApp(
  options?: ExamsAppOptions | Partial<ExamsServiceConfig>,
): ExamsAppInstance {
  let customConfig: Partial<ExamsServiceConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customRepository: IExamsRepository | undefined;
  let customSql: postgres.Sql | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "repository" in options ||
      "sql" in options ||
      "metricsRegistry" in options
    ) {
      const opts = options as ExamsAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customRepository = opts.repository;
      customSql = opts.sql;
      customMetricsRegistry = opts.metricsRegistry;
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
  let activeSql: postgres.Sql | undefined = customSql;
  let ownsSqlClient = false;

  if (customRepository) {
    repository = customRepository;
  } else if (activeSql) {
    repository = createPostgresExamsRepository(activeSql);
  } else if (config.examsDatabaseUrl) {
    activeSql = createExamsDbClient(config.examsDatabaseUrl);
    ownsSqlClient = true;
    repository = createPostgresExamsRepository(activeSql);
  } else if (config.environment === "test") {
    repository = createInMemoryExamsRepository();
  } else {
    throw new Error(
      "createExamsApp: EXAMS_DATABASE_URL is required for Practice Exams standalone service.",
    );
  }

  if (activeSql) {
    const dbClient = activeSql;
    healthManager.registerCheck("exams_database", async () => {
      const result = await checkExamsDbHealth(dbClient);
      return {
        ok: result.ok,
        message: result.ok
          ? "Exams PostgreSQL database is reachable"
          : `Exams PostgreSQL unreachable: ${result.error ?? "unknown error"}`,
        metadata: { latencyMs: result.latencyMs },
      };
    });
  } else {
    healthManager.registerCheck("exams_repository", async () => {
      return {
        ok: true,
        message: "Exams in-memory repository is active",
      };
    });
  }

  server.use(createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }));
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(
    server,
    config.environment,
    repository,
    healthManager,
    config.serviceName,
    startTime,
    createServiceAuthPolicy({
      registryJson: config.serviceAuthCallersJson,
      legacySecret: config.serviceSecret,
      configName: "EXAMS_SERVICE_AUTH_CALLERS_JSON",
    }),
  );

  const close = async (): Promise<void> => {
    await server.close();
    if (ownsSqlClient && activeSql) {
      await activeSql.end();
    }
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
    repository,
    sql: activeSql,
    close,
  };
}
