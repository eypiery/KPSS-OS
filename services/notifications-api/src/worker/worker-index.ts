/**
 * @fileoverview Entry point for the Notifications delivery worker process (W11-N; `npm run worker`).
 *
 * OFF BY DEFAULT: without `NOTIFICATIONS_DELIVERY_WORKER_ENABLED=1` it logs and exits 0 without opening any database
 * connection. Enabled, it requires the Notifications DB (fail closed) and delivers through the MOCK channels only
 * (D-W11-14; real channels are `W11-EXT-NOTIFICATION-PROVIDERS`). No compose service starts it.
 */

import { createLogger } from "@kpss/service-core";
import type postgres from "postgres";
import { loadConfig } from "../config.js";
import { createNotificationsDbClient } from "../db/client.js";
import { createMockEmailChannel } from "../channels/mock-email.js";
import { createMockPushChannel } from "../channels/mock-push.js";
import { startDeliveryWorker, type DeliveryWorkerLogger } from "./delivery-worker.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const base = createLogger(`${config.serviceName}-worker`, { env: config.environment });
  const logger: DeliveryWorkerLogger = {
    info: (event, data) => base.info(event, data),
    warn: (event, data) => base.warn(event, data),
    error: (event, data) => base.error(event, undefined, data),
  };

  let sql: postgres.Sql | undefined;
  const result = startDeliveryWorker(config, {
    getSql: () => {
      sql = createNotificationsDbClient(config.databaseUrl!);
      return sql;
    },
    adapters: [createMockPushChannel(), createMockEmailChannel()],
    logger,
  });
  if (!result.started) return;

  const shutdown = async (signal: string) => {
    logger.info("notifications_worker_shutting_down", { signal });
    await result.worker.stop();
    await sql?.end({ timeout: 5 });
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));
  logger.info("notifications_worker_started", { workerId: result.worker.workerId, channels: [...config.enabledChannels] });
}

if (process.env.NODE_ENV !== "test") {
  main().catch((err) => {
    console.error("[notifications-worker] failed:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
