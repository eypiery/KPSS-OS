/**
 * @fileoverview Application factory for AI API server.
 *
 * W10-A2 wiring (WAVE10 §4 W10-A2 item 4). Every Wave 10 capability stays OFF by default:
 *  - `/v1/chat` runs on the re-hosted `ChatService` (D-W10-4);
 *  - the coach route is mounted only with `AI_COACH_ORCHESTRATION_ENABLED`, over A1's coach service with the context
 *    source `AI_CONTEXT_SOURCE` selects (`owner` default | `projection`), A1's coach provider set, and W10-D's retrieval
 *    port. The coach persists through ai-api's own repository, so an enabled coach without the AI database refuses to
 *    start (fail closed);
 *  - the retrieval port is always created (`createRetrievalPort`; a disabled port when the flag is off). Its poll
 *    lifecycle is owned here (W10-D decision 5): the factory never starts it; `index.ts` calls `retrieval.start()` once
 *    the server listens, and `close()` calls `retrieval.stop()`;
 *  - the tool gateway is created from `tools/index.ts` (`createToolGateway`; `TOOLS_DISABLED` unless enabled with a
 *    registered tool — the shipped registry is empty). No provider tool calling is wired (D-W10-14), so no route uses it.
 * `createAiApp` keeps its existing options; every new dependency is an optional override.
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
import { AiOrchestrationConfigError, type AiApiConfig, loadConfig, validateAiOrchestrationConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { ChatService } from "./orchestration/chat-service.js";
import { createCoachService, type CoachProviderSet, type CoachService } from "./orchestration/coach-service.js";
import { createOwnerContextClients, createOwnerLearnerContextSource } from "./orchestration/context-builder.js";
import { createProjectionLearnerContextSource } from "./orchestration/context-source-projection.js";
import type { Clock } from "./orchestration/istanbul-clock.js";
import type { LearnerContextSource, ToolGatewayPort } from "./orchestration/ports.js";
import { createCoachProviderSet } from "./providers/coach-provider-factory.js";
import { createProviderBundle, type ProviderBundle } from "./providers/provider-factory.js";
import { createRetrievalPort, type ManagedRetrievalPort } from "./retrieval/index.js";
import { createProjectionContextClients } from "./sources/read-api-ai-context-client.js";
import { createToolGateway } from "./tools/index.js";
import { type IAiPersistenceRepository } from "./domain/types.js";
import { PostgresAiPersistenceRepository } from "./adapters/postgres-ai-persistence-repository.js";
import { createAiDbClient, checkAiDbHealth } from "./db/client.js";

export interface AiAppOptions {
  config?: Partial<AiApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  providerBundle?: ProviderBundle;
  aiService?: ChatService;
  repo?: IAiPersistenceRepository;
  sql?: postgres.Sql;
  metricsRegistry?: RedMetricsRegistry;
  /** W10-A2 — overrides the coach's learner-context source (default: the one `AI_CONTEXT_SOURCE` selects). */
  coachContextSource?: LearnerContextSource;
  /** W10-A2 — overrides the coach's provider set (default: `createCoachProviderSet(config)`). */
  coachProviders?: CoachProviderSet;
  /** W10-A2 — overrides the retrieval port (default: `createRetrievalPort(config.orchestration)`). */
  retrieval?: ManagedRetrievalPort;
  /** W10-A2 — overrides the tool gateway (default: `createToolGateway(config.orchestration)`). */
  toolGateway?: ToolGatewayPort;
  /** W10-A2 — the coach's clock (test seam; default: the system clock). */
  clock?: Clock;
}

export interface AiAppInstance {
  server: HttpServer;
  config: AiApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  providerBundle: ProviderBundle;
  aiService: ChatService;
  /** The coach service, present only when `AI_COACH_ORCHESTRATION_ENABLED` is on. */
  coachService?: CoachService;
  /** The retrieval port (disabled unless `AI_RETRIEVAL_ENABLED`); started by `index.ts`, stopped by `close()`. */
  retrieval: ManagedRetrievalPort;
  toolGateway: ToolGatewayPort;
  repo?: IAiPersistenceRepository;
  sql?: postgres.Sql;
  close: () => Promise<void>;
}

export function createAiApp(options?: AiAppOptions | Partial<AiApiConfig>): AiAppInstance {
  let customConfig: Partial<AiApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customBundle: ProviderBundle | undefined;
  let customAiService: ChatService | undefined;
  let customRepo: IAiPersistenceRepository | undefined;
  let customSql: postgres.Sql | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;
  let customContextSource: LearnerContextSource | undefined;
  let customCoachProviders: CoachProviderSet | undefined;
  let customRetrieval: ManagedRetrievalPort | undefined;
  let customToolGateway: ToolGatewayPort | undefined;
  let customClock: Clock | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "providerBundle" in options ||
      "aiService" in options ||
      "repo" in options ||
      "sql" in options ||
      "metricsRegistry" in options ||
      "coachContextSource" in options ||
      "coachProviders" in options ||
      "retrieval" in options ||
      "toolGateway" in options ||
      "clock" in options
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
      customContextSource = opts.coachContextSource;
      customCoachProviders = opts.coachProviders;
      customRetrieval = opts.retrieval;
      customToolGateway = opts.toolGateway;
      customClock = opts.clock;
    } else {
      customConfig = options as Partial<AiApiConfig>;
    }
  }

  const config: AiApiConfig = {
    ...loadConfig(),
    ...customConfig,
  };
  // An injected orchestration configuration obeys the same startup rules as the environment's (fail closed).
  validateAiOrchestrationConfig(config.orchestration);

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

  const aiService = customAiService ?? new ChatService(providerBundle);
  const retrieval = customRetrieval ?? createRetrievalPort(config.orchestration);
  const toolGateway = customToolGateway ?? createToolGateway(config.orchestration);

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

  let coachService: CoachService | undefined;
  if (config.orchestration.coachOrchestrationEnabled) {
    if (!repo) {
      if (ownsSql && sql) void sql.end({ timeout: 1 }).catch(() => undefined);
      throw new AiOrchestrationConfigError(
        "AI_COACH_ORCHESTRATION_ENABLED requires the AI database (AI_DATABASE_URL): the coach persists threads, messages, usage and rate limits.",
      );
    }
    const contextSource =
      customContextSource ??
      (config.orchestration.contextSource === "projection"
        ? createProjectionLearnerContextSource(createProjectionContextClients(config.orchestration))
        : createOwnerLearnerContextSource(createOwnerContextClients(config.orchestration)));
    coachService = createCoachService({
      repo,
      contextSource,
      providers: customCoachProviders ?? createCoachProviderSet(config),
      retrieval,
      retrievalEnabled: config.orchestration.retrievalEnabled,
      ...(customClock === undefined ? {} : { clock: customClock }),
      onUsageRecordError: (err) => logger.warn("ai_coach_usage_record_failed", { name: err instanceof Error ? err.name : typeof err }),
    });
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

  registerRoutes(server, config, startTime, healthManager, aiService, repo, coachService);

  const close = async (): Promise<void> => {
    retrieval.stop();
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
    coachService,
    retrieval,
    toolGateway,
    repo,
    sql,
    close,
  };
}
