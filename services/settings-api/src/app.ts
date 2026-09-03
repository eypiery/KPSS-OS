/**
 * @fileoverview Settings API application factory and server builder.
 *
 * SETTINGS-CUTOVER-A — runtime persistence is the dedicated Settings PostgreSQL
 * via PostgresSettingsRepository. Fail-closed: a production/dev start with no
 * SETTINGS_DATABASE_URL refuses to boot. No Core DATABASE_URL fallback, no
 * dual-write. In-memory is test-only (explicit `repository` injection).
 */

import postgres from "postgres";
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
import { type SettingsApiConfig, loadConfig } from "./config.js";
import type { ISettingsContentProvider, ISettingsRepository } from "./domain/types.js";
import { PostgresSettingsRepository } from "./adapters/postgres-settings-repository.js";
import { CanonicalContentProvider } from "./adapters/content-provider.js";
import { createSettingsDbClient } from "./db/client.js";
import { registerRoutes } from "./routes/index.js";

export interface SettingsAppOptions {
  config?: Partial<SettingsApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  dbClient?: postgres.Sql;
  repository?: ISettingsRepository;
  contentProvider?: ISettingsContentProvider;
  metricsRegistry?: RedMetricsRegistry;
}

export interface SettingsAppInstance {
  server: HttpServer;
  config: SettingsApiConfig;
  repository: ISettingsRepository;
  dbClient?: postgres.Sql;
  close: () => Promise<void>;
}

export function createSettingsApp(options?: SettingsAppOptions | Partial<SettingsApiConfig>): SettingsAppInstance {
  let customConfig: Partial<SettingsApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customDbClient: postgres.Sql | undefined;
  let customRepo: ISettingsRepository | undefined;
  let customContentProvider: ISettingsContentProvider | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "dbClient" in options ||
      "repository" in options ||
      "contentProvider" in options ||
      "metricsRegistry" in options
    ) {
      const opts = options as SettingsAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customDbClient = opts.dbClient;
      customRepo = opts.repository;
      customContentProvider = opts.contentProvider;
      customMetricsRegistry = opts.metricsRegistry;
    } else {
      customConfig = options as Partial<SettingsApiConfig>;
    }
  }

  const config: SettingsApiConfig = {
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

  const contentProvider = customContentProvider ?? new CanonicalContentProvider();

  let dbClient: postgres.Sql | undefined = customDbClient;
  let ownDbClient = false;
  let repository: ISettingsRepository;

  if (customRepo) {
    repository = customRepo;
  } else {
    if (!dbClient) {
      if (!config.settingsDatabaseUrl) {
        throw new Error(
          "createSettingsApp: SETTINGS_DATABASE_URL is required — the Settings service persists to its dedicated database and never falls back to the Core database.",
        );
      }
      dbClient = createSettingsDbClient({ databaseUrl: config.settingsDatabaseUrl });
      ownDbClient = true;
    }
    repository = new PostgresSettingsRepository(dbClient, contentProvider);
  }

  server.use(createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }));
  server.use(createAuthMiddleware(verifier, { optional: true }));
  registerRoutes(server, config, repository, startTime, dbClient);

  return {
    server,
    config,
    repository,
    dbClient,
    close: async () => {
      await server.close();
      if (ownDbClient && dbClient) {
        await dbClient.end();
      }
    },
  };
}
