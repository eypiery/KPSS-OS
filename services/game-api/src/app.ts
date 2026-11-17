/**
 * @fileoverview Application factory for Game API server.
 * Supports physically isolated PostgreSQL persistence via GAME_DATABASE_URL.
 */

import postgres from "postgres";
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
import { type GameApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { GameDomainService } from "./domain/game-service.js";
import {
  InMemoryGameSessionRepository,
  InMemoryGameResultRepository,
  type GameSessionRepository,
  type GameResultRepository,
} from "./domain/repository.js";
import { MockQuestionProvider, type QuestionProvider } from "./domain/question-provider.js";
import { ContentQuestionProvider } from "./adapters/content-question-provider.js";
import { SAMPLE_GAME_QUESTIONS } from "./domain/mock-data.js";
import { createGameDbClient, checkGameDbHealth } from "./db/client.js";
import {
  PostgresGameSessionRepository,
  PostgresGameResultRepository,
} from "./db/postgres-repository.js";
import { FinalizeMetrics } from "./domain/finalize-metrics.js";

export interface GameAppOptions {
  config?: Partial<GameApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  sql?: postgres.Sql;
  questionProvider?: QuestionProvider;
  sessionRepo?: GameSessionRepository;
  resultRepo?: GameResultRepository;
  gameService?: GameDomainService;
  metricsRegistry?: RedMetricsRegistry;
}

export interface GameAppInstance {
  server: HttpServer;
  config: GameApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  sql?: postgres.Sql;
  questionProvider: QuestionProvider;
  sessionRepo: GameSessionRepository;
  resultRepo: GameResultRepository;
  gameService: GameDomainService;
  /** W11-G — the game-api-local `game_finalize_duplicates_total` counter (`snapshot()`). */
  finalizeMetrics: FinalizeMetrics;
  close: () => Promise<void>;
}

export function createGameApp(options?: GameAppOptions | Partial<GameApiConfig>): GameAppInstance {
  let customConfig: Partial<GameApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customSql: postgres.Sql | undefined;
  let customQuestionProvider: QuestionProvider | undefined;
  let customSessionRepo: GameSessionRepository | undefined;
  let customResultRepo: GameResultRepository | undefined;
  let customGameService: GameDomainService | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "sql" in options ||
      "questionProvider" in options ||
      "sessionRepo" in options ||
      "resultRepo" in options ||
      "gameService" in options ||
      "metricsRegistry" in options
    ) {
      const opts = options as GameAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customSql = opts.sql;
      customQuestionProvider = opts.questionProvider;
      customSessionRepo = opts.sessionRepo;
      customResultRepo = opts.resultRepo;
      customGameService = opts.gameService;
      customMetricsRegistry = opts.metricsRegistry;
    } else {
      customConfig = options as Partial<GameApiConfig>;
    }
  }

  const config: GameApiConfig = {
    ...loadConfig(),
    ...customConfig,
  };

  // W11-G (D-W11-6) — fail closed in production: never fall back silently to in-memory persistence or mock questions.
  // An injected client/repository/provider is an explicit choice, not a silent fallback.
  if (config.environment === "production") {
    const persistenceConfigured =
      Boolean(config.databaseUrl) || Boolean(customSql) || Boolean(customSessionRepo && customResultRepo);
    if (!persistenceConfigured) {
      throw new Error(
        "createGameApp: GAME_DATABASE_URL is required in production; the in-memory fallback is disabled."
      );
    }
    if (!customQuestionProvider && !config.contentApiBaseUrl) {
      throw new Error(
        "createGameApp: CONTENT_API_BASE_URL is required in production; the mock question fallback is disabled."
      );
    }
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

  let sql: postgres.Sql | undefined = customSql;
  if (!sql && config.databaseUrl) {
    sql = createGameDbClient(config.databaseUrl);
  }

  if (sql) {
    const activeSql = sql;
    healthManager.registerCheck("database", async () => {
      const check = await checkGameDbHealth(activeSql);
      return { ok: check.ok, message: check.error };
    });
  }

  const usesMockQuestions = !customQuestionProvider && !config.contentApiBaseUrl;
  const questionProvider =
    customQuestionProvider ??
    (config.contentApiBaseUrl
      ? new ContentQuestionProvider({
          baseUrl: config.contentApiBaseUrl,
          serviceSecret: config.contentApiServiceSecret,
        })
      : new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));

  const sessionRepo =
    customSessionRepo ??
    (sql ? new PostgresGameSessionRepository(sql) : new InMemoryGameSessionRepository());

  const resultRepo =
    customResultRepo ??
    (sql ? new PostgresGameResultRepository(sql) : new InMemoryGameResultRepository());

  const gameService =
    customGameService ??
    new GameDomainService(sessionRepo, resultRepo, questionProvider, { finalizeMetrics: new FinalizeMetrics() });

  // RED (Rate/Errors/Duration) instrumentation on the common HTTP request seam.
  // Registered BEFORE auth so auth-rejected requests are still observed. The
  // matched route template is the operation key — session/match/participant IDs
  // in `/v1/sessions/:id/...` never enter a metric label.
  server.use(
    createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }),
  );

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager, gameService, { mockQuestions: usesMockQuestions });

  const close = async (): Promise<void> => {
    await server.close();
    if (sql) {
      await sql.end({ timeout: 2 });
    }
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
    sql,
    questionProvider,
    sessionRepo,
    resultRepo,
    gameService,
    finalizeMetrics: gameService.finalizeMetrics,
    close,
  };
}
