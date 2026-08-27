/**
 * @fileoverview Settings API application factory and server builder.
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
import { type SettingsApiConfig, loadConfig } from "./config.js";
import type { ISettingsContentProvider, ISettingsRepository } from "./domain/types.js";
import { InMemorySettingsRepository } from "./adapters/in-memory-settings-repository.js";
import { TemporaryCoreSettingsRepository } from "./adapters/temporary-core-settings-repository.js";
import { CanonicalContentProvider } from "./adapters/content-provider.js";
import { registerRoutes } from "./routes/index.js";

export interface SettingsAppOptions {
  config?: Partial<SettingsApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  dbClient?: postgres.Sql;
  repository?: ISettingsRepository;
  contentProvider?: ISettingsContentProvider;
}

export interface SettingsAppInstance {
  server: HttpServer;
  config: SettingsApiConfig;
  repository: ISettingsRepository;
  close: () => Promise<void>;
}

export function createSettingsApp(options?: SettingsAppOptions | Partial<SettingsApiConfig>): SettingsAppInstance {
  let customConfig: Partial<SettingsApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customDbClient: postgres.Sql | undefined;
  let customRepo: ISettingsRepository | undefined;
  let customContentProvider: ISettingsContentProvider | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "dbClient" in options ||
      "repository" in options ||
      "contentProvider" in options
    ) {
      const opts = options as SettingsAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customDbClient = opts.dbClient;
      customRepo = opts.repository;
      customContentProvider = opts.contentProvider;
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

  const contentProvider = customContentProvider ?? new CanonicalContentProvider();

  let repository: ISettingsRepository;
  if (customRepo) {
    repository = customRepo;
  } else if (dbClient) {
    repository = new TemporaryCoreSettingsRepository(dbClient, contentProvider);
  } else {
    repository = new InMemorySettingsRepository(contentProvider);
  }

  server.use(createAuthMiddleware(verifier, { optional: true }));
  registerRoutes(server, config, repository, startTime);

  return {
    server,
    config,
    repository,
    close: async () => {
      await server.close();
      if (ownDbClient && dbClient) {
        await dbClient.end();
      }
    },
  };
}
