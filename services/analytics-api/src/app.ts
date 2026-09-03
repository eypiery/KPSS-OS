/**
 * @fileoverview Application factory for Standalone Analytics API server.
 *
 * INSIGHTS-CUTOVER-A — the persisted `insights` table is now served from the
 * dedicated Analytics PostgreSQL via PostgresInsightsRepository. Fail-closed: a
 * production/dev start with no ANALYTICS_DATABASE_URL and no injected repository
 * refuses to boot. No Core DATABASE_URL fallback, no dual-write. The computed
 * read-model (`IAnalyticsReader`) is unchanged — it derives from Progress.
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
import { type AnalyticsServiceConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { createInMemoryAnalyticsEngine } from "./adapters/in-memory-analytics-adapter.js";
import { createProgressHttpAnalyticsAdapter } from "./adapters/progress-read-adapter.js";
import { createPostgresInsightsRepository } from "./adapters/postgres-insights-repository.js";
import { createAnalyticsDbClient, pingAnalyticsDb } from "./db/client.js";
import type { IAnalyticsReader, IInsightsRepository } from "./domain/types.js";

export interface AnalyticsAppOptions {
  config?: Partial<AnalyticsServiceConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  reader?: IAnalyticsReader;
  insightsRepository?: IInsightsRepository;
  dbClient?: postgres.Sql;
  metricsRegistry?: RedMetricsRegistry;
}

export interface AnalyticsAppInstance {
  server: HttpServer;
  config: AnalyticsServiceConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  reader: IAnalyticsReader;
  insightsRepository: IInsightsRepository;
  dbClient?: postgres.Sql;
  close: () => Promise<void>;
}

export function createAnalyticsApp(
  options?: AnalyticsAppOptions | Partial<AnalyticsServiceConfig>,
): AnalyticsAppInstance {
  let customConfig: Partial<AnalyticsServiceConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customReader: IAnalyticsReader | undefined;
  let customInsightsRepo: IInsightsRepository | undefined;
  let customDbClient: postgres.Sql | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "reader" in options ||
      "insightsRepository" in options ||
      "dbClient" in options ||
      "metricsRegistry" in options
    ) {
      const opts = options as AnalyticsAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customReader = opts.reader;
      customInsightsRepo = opts.insightsRepository;
      customDbClient = opts.dbClient;
      customMetricsRegistry = opts.metricsRegistry;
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

  // INSIGHTS-CUTOVER-A — persisted insights repository. Injected in tests;
  // otherwise the dedicated Analytics DB (fail-closed).
  let dbClient: postgres.Sql | undefined = customDbClient;
  let ownDbClient = false;
  let insightsRepository: IInsightsRepository;

  if (customInsightsRepo) {
    insightsRepository = customInsightsRepo;
  } else {
    if (!dbClient) {
      if (!config.analyticsDatabaseUrl) {
        throw new Error(
          "createAnalyticsApp: ANALYTICS_DATABASE_URL is required — Analytics persists the insights table to its dedicated database and never falls back to the Core database.",
        );
      }
      dbClient = createAnalyticsDbClient({ databaseUrl: config.analyticsDatabaseUrl });
      ownDbClient = true;
    }
    insightsRepository = createPostgresInsightsRepository(dbClient);
  }

  healthManager.registerCheck("read_engine", async () => {
    return { ok: true, message: "Analytics read engine is active" };
  });
  if (dbClient) {
    const client = dbClient;
    healthManager.registerCheck("insights_db", async () => {
      const ok = await pingAnalyticsDb(client);
      return { ok, message: ok ? "Analytics DB reachable" : "Analytics DB unreachable" };
    });
  }

  server.use(createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }));
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, reader, insightsRepository, dbClient);

  const close = async (): Promise<void> => {
    await server.close();
    if (ownDbClient && dbClient) {
      await dbClient.end();
    }
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
    reader,
    insightsRepository,
    dbClient,
    close,
  };
}
