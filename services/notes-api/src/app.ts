/**
 * @fileoverview Application factory for Standalone Notes API server.
 */

import type { TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createAuthMiddleware,
  SupabaseTokenVerifier,
  type StructuredLogger,
} from "@kpss/service-core";
import { type NotesServiceConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { createInMemoryNotesRepository } from "./adapters/in-memory-notes-adapter.js";
import { createTemporaryCoreNotesAdapter } from "./adapters/temporary-core-notes-adapter.js";
import type { INotesRepository } from "./domain/types.js";

export interface NotesAppOptions {
  config?: Partial<NotesServiceConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  repository?: INotesRepository;
}

export interface NotesAppInstance {
  server: HttpServer;
  config: NotesServiceConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  verifier: TokenVerifier;
  logger: StructuredLogger;
  repository: INotesRepository;
  close: () => Promise<void>;
}

export function createNotesApp(
  options?: NotesAppOptions | Partial<NotesServiceConfig>,
): NotesAppInstance {
  let customConfig: Partial<NotesServiceConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customRepository: INotesRepository | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "repository" in options
    ) {
      const opts = options as NotesAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customRepository = opts.repository;
    } else {
      customConfig = options as Partial<NotesServiceConfig>;
    }
  }

  const config: NotesServiceConfig = {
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
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    });

  let repository: INotesRepository;
  if (customRepository) {
    repository = customRepository;
  } else if (config.environment === "test") {
    repository = createInMemoryNotesRepository();
  } else {
    repository = createTemporaryCoreNotesAdapter();
  }

  healthManager.registerCheck("notes_repository", async () => {
    return {
      ok: true,
      message: "Notes repository is active",
    };
  });

  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config.environment, repository);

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
    repository,
    close,
  };
}
