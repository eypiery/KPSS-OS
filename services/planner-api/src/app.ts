/**
 * @fileoverview Planner API application factory and server builder.
 * Physical Isolation: Production runtime connects strictly to dedicated Planner PostgreSQL.
 */

import type postgres from "postgres";
import type { TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  SupabaseTokenVerifier,
  createAuthMiddleware,
  createLogger,
  createRedMetricsMiddleware,
  type RedMetricsRegistry,
  type StructuredLogger,
} from "@kpss/service-core";
import { type PlannerServiceConfig, loadConfig } from "./config.js";
import { type IPlannerClock, IstanbulPlannerClock } from "./domain/clock.js";
import type {
  IPlannerCurriculumProvider,
  IPlannerProgressProvider,
  IPlannerRepository,
  IPlannerSettingsProvider,
} from "./domain/types.js";
import { createPlannerDbClient, pingPlannerDb } from "./db/client.js";
import { InMemoryPlannerRepository } from "./adapters/in-memory-planner-repository.js";
import { PostgresPlannerRepository } from "./adapters/postgres-planner-repository.js";
import { createPlannerBaselineSource } from "./adapters/planner-baseline-source.js";
import {
  CanonicalPlannerCurriculumProvider,
  HttpPlannerProgressProvider,
  HttpPlannerSettingsProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "./adapters/providers.js";
import { registerRoutes } from "./routes/index.js";

export interface PlannerAppOptions {
  config?: Partial<PlannerServiceConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  dbClient?: postgres.Sql;
  repository?: IPlannerRepository;
  clock?: IPlannerClock;
  curriculumProvider?: IPlannerCurriculumProvider;
  settingsProvider?: IPlannerSettingsProvider;
  progressProvider?: IPlannerProgressProvider;
  metricsRegistry?: RedMetricsRegistry;
}

export interface PlannerAppInstance {
  server: HttpServer;
  config: PlannerServiceConfig;
  repository: IPlannerRepository;
  clock: IPlannerClock;
  settingsProvider: IPlannerSettingsProvider;
  progressProvider: IPlannerProgressProvider;
  curriculumProvider: IPlannerCurriculumProvider;
  dbClient?: postgres.Sql;
  close: () => Promise<void>;
}

export function createPlannerApp(options?: PlannerAppOptions | Partial<PlannerServiceConfig>): PlannerAppInstance {
  let customConfig: Partial<PlannerServiceConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customDbClient: postgres.Sql | undefined;
  let customRepo: IPlannerRepository | undefined;
  let customClock: IPlannerClock | undefined;
  let customCurriculumProvider: IPlannerCurriculumProvider | undefined;
  let customSettingsProvider: IPlannerSettingsProvider | undefined;
  let customProgressProvider: IPlannerProgressProvider | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "dbClient" in options ||
      "repository" in options ||
      "clock" in options ||
      "curriculumProvider" in options ||
      "settingsProvider" in options ||
      "progressProvider" in options ||
      "metricsRegistry" in options
    ) {
      const opts = options as PlannerAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customDbClient = opts.dbClient;
      customRepo = opts.repository;
      customClock = opts.clock;
      customCurriculumProvider = opts.curriculumProvider;
      customSettingsProvider = opts.settingsProvider;
      customProgressProvider = opts.progressProvider;
      customMetricsRegistry = opts.metricsRegistry;
    } else {
      customConfig = options as Partial<PlannerServiceConfig>;
    }
  }

  const config: PlannerServiceConfig = {
    ...loadConfig(),
    ...customConfig,
  };

  const startTime = Date.now();
  const logger = customLogger ?? createLogger(config.serviceName, { env: config.environment });
  const server = new HttpServer({ serviceName: config.serviceName, logger });

  const verifier: TokenVerifier =
    customVerifier ??
    new SupabaseTokenVerifier({
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    });

  let dbClient: postgres.Sql | undefined = customDbClient;
  let ownDbClient = false;

  if (!dbClient && config.databaseUrl) {
    dbClient = createPlannerDbClient({ databaseUrl: config.databaseUrl });
    ownDbClient = true;
  }

  const clock = customClock ?? new IstanbulPlannerClock();
  const curriculumProvider = customCurriculumProvider ?? new CanonicalPlannerCurriculumProvider();

  // Production runtime wires real HTTP providers; test mode defaults to in-memory if not injected
  const settingsProvider =
    customSettingsProvider ??
    (config.environment === "test"
      ? new InMemoryPlannerSettingsProvider()
      : new HttpPlannerSettingsProvider(config.settingsApiBaseUrl || "http://127.0.0.1:3008"));

  const progressProvider =
    customProgressProvider ??
    (config.environment === "test"
      ? new InMemoryPlannerProgressProvider()
      : new HttpPlannerProgressProvider(
          config.progressApiBaseUrl || "http://127.0.0.1:3005",
          config.progressServiceSecret,
        ));

  let repository: IPlannerRepository;
  if (customRepo) {
    repository = customRepo;
  } else if (dbClient) {
    repository = new PostgresPlannerRepository(dbClient);
  } else if (config.environment === "test") {
    repository = new InMemoryPlannerRepository();
  } else {
    throw new Error(
      "Planner API requires PLANNER_DATABASE_URL to be configured in production runtime. Refusing to start without dedicated database.",
    );
  }

  server.use(createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }));
  server.use(createAuthMiddleware(verifier, { optional: true }));
  registerRoutes(
    server,
    config,
    repository,
    clock,
    curriculumProvider,
    settingsProvider,
    progressProvider,
    startTime,
    {
      dbPing: dbClient ? () => pingPlannerDb(dbClient!) : undefined,
    },
    dbClient ? createPlannerBaselineSource(dbClient) : undefined, // W8-B: planner.get-planner-baseline v1 (PostgreSQL only)
  );

  return {
    server,
    config,
    repository,
    clock,
    settingsProvider,
    progressProvider,
    curriculumProvider,
    dbClient,
    close: async () => {
      await server.close();
      if (ownDbClient && dbClient) {
        await dbClient.end();
      }
    },
  };
}
