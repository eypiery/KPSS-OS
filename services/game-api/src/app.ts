/**
 * @fileoverview Application factory for Game API server.
 */

import { type TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createAuthMiddleware,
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
import { SAMPLE_GAME_QUESTIONS } from "./domain/mock-data.js";

export interface GameAppOptions {
  config?: Partial<GameApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  questionProvider?: QuestionProvider;
  sessionRepo?: GameSessionRepository;
  resultRepo?: GameResultRepository;
  gameService?: GameDomainService;
}

export interface GameAppInstance {
  server: HttpServer;
  config: GameApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  questionProvider: QuestionProvider;
  sessionRepo: GameSessionRepository;
  resultRepo: GameResultRepository;
  gameService: GameDomainService;
}

export function createGameApp(options?: GameAppOptions | Partial<GameApiConfig>): GameAppInstance {
  let customConfig: Partial<GameApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customQuestionProvider: QuestionProvider | undefined;
  let customSessionRepo: GameSessionRepository | undefined;
  let customResultRepo: GameResultRepository | undefined;
  let customGameService: GameDomainService | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "questionProvider" in options ||
      "sessionRepo" in options ||
      "resultRepo" in options ||
      "gameService" in options
    ) {
      const opts = options as GameAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customQuestionProvider = opts.questionProvider;
      customSessionRepo = opts.sessionRepo;
      customResultRepo = opts.resultRepo;
      customGameService = opts.gameService;
    } else {
      customConfig = options as Partial<GameApiConfig>;
    }
  }

  const config: GameApiConfig = {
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

  const questionProvider =
    customQuestionProvider ?? new MockQuestionProvider(SAMPLE_GAME_QUESTIONS);
  const sessionRepo = customSessionRepo ?? new InMemoryGameSessionRepository();
  const resultRepo = customResultRepo ?? new InMemoryGameResultRepository();

  const gameService =
    customGameService ??
    new GameDomainService(sessionRepo, resultRepo, questionProvider);

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager, gameService);

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
    questionProvider,
    sessionRepo,
    resultRepo,
    gameService,
  };
}
