/**
 * @fileoverview Application factory for Content Service API.
 */

import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createRedMetricsMiddleware,
  type RedMetricsRegistry,
  type StructuredLogger,
} from "@kpss/service-core";
import { getPlayableLessons, getQuestionPool } from "@kpss/study-content";
import { type ContentApiConfig, loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";

export interface ContentAppOptions {
  config?: Partial<ContentApiConfig>;
  logger?: StructuredLogger;
  metricsRegistry?: RedMetricsRegistry;
}

export interface ContentAppInstance {
  server: HttpServer;
  config: ContentApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  logger: StructuredLogger;
  close: () => Promise<void>;
}

export function createContentApp(options?: ContentAppOptions | Partial<ContentApiConfig>): ContentAppInstance {
  let customConfig: Partial<ContentApiConfig> | undefined;
  let customLogger: StructuredLogger | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;

  if (options) {
    if ("config" in options || "logger" in options || "metricsRegistry" in options) {
      const opts = options as ContentAppOptions;
      customConfig = opts.config;
      customLogger = opts.logger;
      customMetricsRegistry = opts.metricsRegistry;
    } else {
      customConfig = options as Partial<ContentApiConfig>;
    }
  }

  const config: ContentApiConfig = {
    ...loadConfig(),
    ...customConfig,
  };

  const startTime = Date.now();
  const logger = customLogger ?? createLogger(config.serviceName, { env: config.environment });
  const server = new HttpServer({ serviceName: config.serviceName, logger });
  const healthManager = new HealthCheckManager();

  // Register catalog readiness check
  healthManager.registerCheck("catalog", async () => {
    try {
      const lessons = getPlayableLessons();
      const pool = getQuestionPool();
      const ok = lessons.length > 0 && pool.length > 0;
      return { ok, message: ok ? undefined : "Content catalog empty" };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  });

  // RED (Rate/Errors/Duration) instrumentation on the common HTTP request seam.
  // Uses the matched route template as the operation key — Content Delivery's
  // topic/subject slugs and content/version identifiers never enter a label.
  server.use(
    createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }),
  );

  registerRoutes(server, config, startTime, healthManager);

  const close = async (): Promise<void> => {
    await server.close();
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    logger,
    close,
  };
}
