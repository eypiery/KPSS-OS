/**
 * @fileoverview Application factory for Social API server.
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
import { type SocialApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { StandaloneSocialService } from "./domain/social-service.js";
import { createInMemorySocialRepositories } from "./adapters/in-memory-social-repository.js";
import type { SocialRepositories } from "./domain/ports.js";

export interface SocialAppOptions {
  config?: Partial<SocialApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  repositories?: SocialRepositories;
  socialService?: StandaloneSocialService;
}

export interface SocialAppInstance {
  server: HttpServer;
  config: SocialApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  repositories: SocialRepositories;
  socialService: StandaloneSocialService;
  close: () => Promise<void>;
}

export function createSocialApp(options?: SocialAppOptions | Partial<SocialApiConfig>): SocialAppInstance {
  let customConfig: Partial<SocialApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customRepos: SocialRepositories | undefined;
  let customService: StandaloneSocialService | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "repositories" in options ||
      "socialService" in options
    ) {
      const opts = options as SocialAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customRepos = opts.repositories;
      customService = opts.socialService;
    } else {
      customConfig = options as Partial<SocialApiConfig>;
    }
  }

  const config: SocialApiConfig = {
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

  const repositories = customRepos ?? createInMemorySocialRepositories();
  const socialService = customService ?? new StandaloneSocialService(repositories);

  // Register internal readiness check for Social persistence
  healthManager.registerCheck("persistence", async () => {
    return {
      ok: true,
      message: "Social persistence adapter is ready",
    };
  });

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager, socialService);

  const close = async (): Promise<void> => {
    await server.close();
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    verifier,
    logger,
    repositories,
    socialService,
    close,
  };
}
