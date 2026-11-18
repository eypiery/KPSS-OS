/**
 * @fileoverview Application factory for the Notifications API (W11-N, WAVE11_EXECUTION_BRIEF §4 "W11-N").
 *
 * - Own database only (the Notifications DB; `config.databaseUrl` or an injected client).
 * - Routes: `/health/live`, `/health/ready`, `/v1/meta`. No user route (D-W11-3).
 * - Fail closed in production: no database → `createNotificationsApp` throws (an injected client is an explicit choice).
 * - The delivery worker is NEVER started here; it is a separate, off-by-default process (`worker/worker-index.ts`).
 *
 * The factory reads no environment: the entry point passes `loadConfig()` from `config.ts`; tests and W11-X pass a
 * partial config (merged over the static defaults of `app-config.ts`).
 */

import type postgres from "postgres";
import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createRedMetricsMiddleware,
  type RedMetricsRegistry,
  type StructuredLogger,
} from "@kpss/service-core";
import { resolveNotificationsConfig, type NotificationsApiConfig } from "./app-config.js";
import { registerRoutes } from "./routes/index.js";
import { createNotificationsDbClient, checkNotificationsDbHealth } from "./db/client.js";

export interface NotificationsAppOptions {
  config?: Partial<NotificationsApiConfig>;
  logger?: StructuredLogger;
  dbClient?: postgres.Sql;
  metricsRegistry?: RedMetricsRegistry;
}

export interface NotificationsAppInstance {
  server: HttpServer;
  config: NotificationsApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  logger: StructuredLogger;
  dbClient?: postgres.Sql;
  close: () => Promise<void>;
}

export function createNotificationsApp(options: NotificationsAppOptions = {}): NotificationsAppInstance {
  const config = resolveNotificationsConfig(options.config);

  if (config.environment === "production" && !config.databaseUrl && !options.dbClient) {
    throw new Error(
      "createNotificationsApp: NOTIFICATIONS_DATABASE_URL is required in production (fail closed; no fallback)."
    );
  }

  const startTime = Date.now();
  const logger = options.logger ?? createLogger(config.serviceName, { env: config.environment });
  const server = new HttpServer({ serviceName: config.serviceName, logger });
  const healthManager = new HealthCheckManager();

  let dbClient = options.dbClient;
  let ownDbClient = false;
  if (!dbClient && config.databaseUrl) {
    dbClient = createNotificationsDbClient(config.databaseUrl);
    ownDbClient = true;
  }

  if (dbClient) {
    const activeDb = dbClient;
    healthManager.registerCheck("persistence", async () => {
      const health = await checkNotificationsDbHealth(activeDb);
      return {
        ok: health.ok,
        message: health.ok ? "Notifications PostgreSQL persistence is healthy" : "Notifications DB unreachable",
      };
    });
  }

  server.use(createRedMetricsMiddleware({ serviceName: config.serviceName, registry: options.metricsRegistry }));
  registerRoutes(server, config, startTime, healthManager);

  const close = async (): Promise<void> => {
    await server.close();
    if (ownDbClient && dbClient) {
      await dbClient.end({ timeout: 1 });
    }
  };

  return { server, config, startTime, healthManager, logger, dbClient, close };
}
