/**
 * @fileoverview Planner API application factory and server builder.
 */

import postgres from "postgres";
import type { TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  SupabaseTokenVerifier,
  createAuthMiddleware,
  createLogger,
  type StructuredLogger,
} from "@kpss/service-core";
import { type PlannerServiceConfig, loadConfig } from "./config.js";
import { type IPlannerClock, IstanbulPlannerClock } from "./domain/clock.js";
import type {
  IPlannerContentProvider,
  IPlannerProgressProvider,
  IPlannerRepository,
  IPlannerSettingsProvider,
} from "./domain/types.js";
import { InMemoryPlannerRepository } from "./adapters/in-memory-planner-repository.js";
import { TemporaryCorePlannerRepository } from "./adapters/temporary-core-planner-repository.js";
import {
  CanonicalPlannerContentProvider,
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
  contentProvider?: IPlannerContentProvider;
  settingsProvider?: IPlannerSettingsProvider;
  progressProvider?: IPlannerProgressProvider;
}

export interface PlannerAppInstance {
  server: HttpServer;
  config: PlannerServiceConfig;
  repository: IPlannerRepository;
  clock: IPlannerClock;
  settingsProvider: IPlannerSettingsProvider;
  progressProvider: IPlannerProgressProvider;
  contentProvider: IPlannerContentProvider;
  close: () => Promise<void>;
}

export function createPlannerApp(options?: PlannerAppOptions | Partial<PlannerServiceConfig>): PlannerAppInstance {
  let customConfig: Partial<PlannerServiceConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customDbClient: postgres.Sql | undefined;
  let customRepo: IPlannerRepository | undefined;
  let customClock: IPlannerClock | undefined;
  let customContentProvider: IPlannerContentProvider | undefined;
  let customSettingsProvider: IPlannerSettingsProvider | undefined;
  let customProgressProvider: IPlannerProgressProvider | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "dbClient" in options ||
      "repository" in options ||
      "clock" in options ||
      "contentProvider" in options ||
      "settingsProvider" in options ||
      "progressProvider" in options
    ) {
      const opts = options as PlannerAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customDbClient = opts.dbClient;
      customRepo = opts.repository;
      customClock = opts.clock;
      customContentProvider = opts.contentProvider;
      customSettingsProvider = opts.settingsProvider;
      customProgressProvider = opts.progressProvider;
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
    dbClient = postgres(config.databaseUrl, {
      max: 10,
      idle_timeout: 20,
      connect_timeout: 10,
    });
    ownDbClient = true;
  }

  const clock = customClock ?? new IstanbulPlannerClock();
  const contentProvider = customContentProvider ?? new CanonicalPlannerContentProvider();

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
      : new HttpPlannerProgressProvider(config.progressApiBaseUrl || "http://127.0.0.1:3005"));

  let repository: IPlannerRepository;
  if (customRepo) {
    repository = customRepo;
  } else if (dbClient) {
    repository = new TemporaryCorePlannerRepository(dbClient);
  } else {
    repository = new InMemoryPlannerRepository();
  }

  server.use(createAuthMiddleware(verifier, { optional: true }));
  registerRoutes(
    server,
    config,
    repository,
    clock,
    contentProvider,
    settingsProvider,
    progressProvider,
    startTime,
  );

  return {
    server,
    config,
    repository,
    clock,
    settingsProvider,
    progressProvider,
    contentProvider,
    close: async () => {
      await server.close();
      if (ownDbClient && dbClient) {
        await dbClient.end();
      }
    },
  };
}
