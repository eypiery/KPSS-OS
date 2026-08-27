/**
 * @fileoverview Application factory for AI API server.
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
import { type AiApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import { StandaloneAiService } from "./domain/ai-service.js";
import { createProviderBundle, type ProviderBundle } from "./providers/provider-factory.js";

export interface AiAppOptions {
  config?: Partial<AiApiConfig>;
  verifier?: TokenVerifier;
  logger?: StructuredLogger;
  providerBundle?: ProviderBundle;
  aiService?: StandaloneAiService;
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
  close: () => Promise<void>;
}

export function createAiApp(options?: AiAppOptions | Partial<AiApiConfig>): AiAppInstance {
  let customConfig: Partial<AiApiConfig> | undefined;
  let customVerifier: TokenVerifier | undefined;
  let customLogger: StructuredLogger | undefined;
  let customBundle: ProviderBundle | undefined;
  let customAiService: StandaloneAiService | undefined;

  if (options) {
    if (
      "config" in options ||
      "verifier" in options ||
      "logger" in options ||
      "providerBundle" in options ||
      "aiService" in options
    ) {
      const opts = options as AiAppOptions;
      customConfig = opts.config;
      customVerifier = opts.verifier;
      customLogger = opts.logger;
      customBundle = opts.providerBundle;
      customAiService = opts.aiService;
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

  // Register internal readiness check for provider configuration (zero LLM calls / zero billing on health probe)
  healthManager.registerCheck("providers", async () => {
    const isConfigured = Boolean(config.fakeAiEnabled || (config.nvidiaApiKey && config.nvidiaApiKey.length > 0));
    return {
      ok: isConfigured,
      message: isConfigured ? "AI provider configuration is valid" : "Missing NVIDIA_NIM_API_KEY",
    };
  });

  // Attach optional auth middleware: parses Authorization Bearer header if present
  server.use(createAuthMiddleware(verifier, { optional: true }));

  registerRoutes(server, config, startTime, healthManager, aiService);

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
    providerBundle,
    aiService,
    close,
  };
}
