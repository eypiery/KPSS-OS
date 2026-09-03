/**
 * @fileoverview Application factory for AI API server.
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
import { type AiApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { StandaloneAiService } from "./domain/ai-service.js";
import { createProviderBundle, type ProviderBundle } from "./providers/provider-factory.js";
import { type IAiPersistenceRepository } from "./domain/types.js";
import { PostgresAiPersistenceRepository } from "./adapters/postgres-ai-persistence-repository.js";
import { createAiDbClient, checkAiDbHealth } from "./db/client.js";

export interface AiAppOptions {
  config?: Partial<AiApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  providerBundle?: ProviderBundle;
  aiService?: StandaloneAiService;
  repo?: IAiPersistenceRepository;
  sql?: postgres.Sql;
  metricsRegistry?: RedMetricsRegistry;
}

export interface AiAppInstance {
  server: HttpServer;
  config: AiApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  providerBundle: ProviderBundle;
  aiService: StandaloneAiService;
  repo?: IAiPersistenceRepository;
  sql?: postgres.Sql;
  close: () => Promise<void>;
}

export function createAiApp(options?: AiAppOptions | Partial<AiApiConfig>): AiAppInstance {
  let customConfig: Partial<AiApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customBundle: ProviderBundle | undefined;
  let customAiService: StandaloneAiService | undefined;
  let customRepo: IAiPersistenceRepository | undefined;
  let customSql: postgres.Sql | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "providerBundle" in options ||
      "aiService" in options ||
      "repo" in options ||
      "sql" in options ||
      "metricsRegistry" in options
    ) {
      const opts = options as AiAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customBundle = opts.providerBundle;
      customAiService = opts.aiService;
      customRepo = opts.repo;
      customSql = opts.sql;
      customMetricsRegistry = opts.metricsRegistry;
    } else {
      customConfig = options as Partial<AiApiConfig>;
    }
  }

  const config: AiApiConfig = {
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
      supabaseUrl: config.supabaseUrl,
      supabaseAnonKey: config.supabaseAnonKey,
    });

  const providerBundle = customBundle ?? createProviderBundle(config);

  const aiService = customAiService ?? new StandaloneAiService(providerBundle);

  let repo = customRepo;
  let sql = customSql;
  let ownsSql = false;

  if (!repo) {
    if (sql) {
      repo = new PostgresAiPersistenceRepository(sql);
    } else if (config.databaseUrl) {
      try {
        sql = createAiDbClient(config.databaseUrl);
        repo = new PostgresAiPersistenceRepository(sql);
        ownsSql = true;
      } catch {
        // Fallback: persistence routes remain unmounted if DB connection cannot be initialized
      }
    }
  }

  // Register internal readiness check for provider configuration (zero LLM calls / zero billing on health probe)
  healthManager.registerCheck("providers", async () => {
    const isConfigured = Boolean(config.fakeAiEnabled || (config.nvidiaApiKey && config.nvidiaApiKey.length > 0));
    return {
      ok: isConfigured,
      message: isConfigured ? "AI provider configuration is valid" : "Missing NVIDIA_NIM_API_KEY",
    };
  });

  // Register AI database readiness check when persistence is configured
  if (sql) {
    const activeSql = sql;
    healthManager.registerCheck("database", async () => {
      const res = await checkAiDbHealth(activeSql);
      return {
        ok: res.ok,
        message: res.ok ? "AI Database connection is healthy" : (res.error ?? "AI Database connection check failed"),
      };
    });
  }

  // Attach RED metrics middleware
  server.use(createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }));

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager, aiService, repo);

  const close = async (): Promise<void> => {
    await server.close();
    if (ownsSql && sql) {
      await sql.end({ timeout: 1 });
    }
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
    providerBundle,
    aiService,
    repo,
    sql,
    close,
  };
}
