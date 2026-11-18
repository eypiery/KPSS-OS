/**
 * @fileoverview Application factory for Social API server.
 */

import type postgres from "postgres";
import { type TokenVerifier } from "@kpss/contracts";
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
import { type SocialApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { StandaloneSocialService } from "./domain/social-service.js";
import { createInMemorySocialRepositories } from "./adapters/in-memory-social-repository.js";
import { createPostgresSocialRepositories } from "./adapters/postgres-social-repository.js";
import { createSocialDbClient, checkSocialDbHealth } from "./db/client.js";
import type { SocialRepositories } from "./domain/ports.js";

export interface SocialAppOptions {
  config?: Partial<SocialApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  dbClient?: postgres.Sql;
  repositories?: SocialRepositories;
  socialService?: StandaloneSocialService;
  metricsRegistry?: RedMetricsRegistry;
}

export interface SocialAppInstance {
  server: HttpServer;
  config: SocialApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  dbClient?: postgres.Sql;
  repositories: SocialRepositories;
  socialService: StandaloneSocialService;
  close: () => Promise<void>;
}

export function createSocialApp(options?: SocialAppOptions | Partial<SocialApiConfig>): SocialAppInstance {
  let customConfig: Partial<SocialApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customDbClient: postgres.Sql | undefined;
  let customRepos: SocialRepositories | undefined;
  let customService: StandaloneSocialService | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "dbClient" in options ||
      "repositories" in options ||
      "socialService" in options ||
      "metricsRegistry" in options
    ) {
      const opts = options as SocialAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customDbClient = opts.dbClient;
      customRepos = opts.repositories;
      customService = opts.socialService;
      customMetricsRegistry = opts.metricsRegistry;
    } else {
      customConfig = options as Partial<SocialApiConfig>;
    }
  }

  const config: SocialApiConfig = {
    ...loadConfig(),
    ...customConfig,
  };

  // W11-S (D-W11-6) — fail closed in production: never fall back silently to in-memory persistence. Injected
  // repositories or an injected DB client are an explicit choice, not a silent fallback.
  if (config.environment === "production" && !config.databaseUrl && !customDbClient && !customRepos) {
    throw new Error(
      "createSocialApp: SOCIAL_DATABASE_URL is required in production; the in-memory fallback is disabled."
    );
  }

  const startTime = Date.now();
  const logger = customLogger ?? createLogger(config.serviceName, { env: config.environment });
  const server = new HttpServer({ serviceName: config.serviceName, logger });
  const healthManager = new HealthCheckManager();

  const verifier: TokenVerifier =
    customVerifier ??
    new SupabaseTokenVerifier({
      supabaseUrl: config.supabaseUrl,
      supabaseAnonKey: config.supabaseAnonKey,
    });

  let dbClient: postgres.Sql | undefined = customDbClient;
  let ownDbClient = false;

  if (!dbClient && config.databaseUrl) {
    dbClient = createSocialDbClient(config.databaseUrl);
    ownDbClient = true;
  }

  let repositories: SocialRepositories;
  let usesInMemoryFallback = false;
  if (customRepos) {
    repositories = customRepos;
  } else if (dbClient) {
    repositories = createPostgresSocialRepositories(dbClient);
  } else {
    // In-memory fallback for test/dev when no DB configured (reported on /health/ready, refused in production)
    repositories = createInMemorySocialRepositories();
    usesInMemoryFallback = true;
  }

  const socialService = customService ?? new StandaloneSocialService(repositories);

  // Register internal readiness check for Social persistence
  if (dbClient) {
    const activeDb = dbClient;
    healthManager.registerCheck("persistence", async () => {
      const health = await checkSocialDbHealth(activeDb);
      return {
        ok: health.ok,
        message: health.ok ? "Social PostgreSQL persistence is healthy" : (health.error ?? "Social DB unreachable"),
      };
    });
  } else {
    healthManager.registerCheck("persistence", async () => {
      return {
        ok: true,
        message: "Social in-memory test persistence is ready",
      };
    });
  }

  // Attach RED metrics middleware
  server.use(createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }));

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager, socialService, {
    inMemoryPersistence: usesInMemoryFallback,
  });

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
    socialService,
    close,
  };
}
