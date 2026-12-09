/**
 * @fileoverview W11-R — entry point for the Notifications `notification.created` backbone consumer process
 * (`npm run consume`; WAVE11_EXECUTION_BRIEF §4 W11-R, §3.6). The HTTP API and the delivery worker never start it.
 *
 * OFF BY DEFAULT: without `NOTIFICATIONS_CONSUMER_ENABLED=1` it logs and exits 0 without opening any database
 * connection. Enabled, it requires the Notifications DB (`config.ts`, fail closed) and the backbone URL
 * (`backbone/consumer-config.ts`, the only reader of that variable in notifications-api), reads the backbone over a
 * read-only connection and records into the Notifications DB. No compose service starts it.
 */

import type postgres from "postgres";
import { createLogger } from "@kpss/service-core";
import { loadConfig } from "./config.js";
import { createNotificationsDbClient } from "./db/client.js";
import { resolveNotificationsConsumerConfig } from "./backbone/consumer-config.js";
import { runNotificationConsumerIfEnabled } from "./backbone/notification-consumer.js";
import { openBackboneReadConnection } from "./backbone/platform-backbone-reader.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(`${config.serviceName}-consumer`, { env: config.environment });
  // Resolved BEFORE any connection opens: a malformed flag or URL fails the process closed.
  const consumerConfig = resolveNotificationsConsumerConfig(config.databaseUrl);
  if (!consumerConfig.enabled) {
    logger.info("notification_consumer_disabled", { flag: "NOTIFICATIONS_CONSUMER_ENABLED" });
    return;
  }
  if (!config.databaseUrl) {
    throw new Error("notification consumer: the Notifications database URL is required when the consumer is enabled");
  }

  const controller = new AbortController();
  const shutdown = (signal: string) => {
    logger.info("notification_consumer_shutting_down", { signal });
    controller.abort();
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));

  let sql: postgres.Sql | undefined;
  try {
    const summary = await runNotificationConsumerIfEnabled(consumerConfig, {
      getNotificationsSql: () => {
        sql = createNotificationsDbClient(config.databaseUrl!);
        return sql;
      },
      connect: openBackboneReadConnection,
      channels: config.enabledChannels,
      signal: controller.signal,
      logger,
    });
    logger.info("notification_consumer_stopped", { ...(summary ?? {}) });
  } finally {
    await sql?.end({ timeout: 3 });
  }
}

if (process.env.NODE_ENV !== "test") {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[notifications-consumer] failed:", err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
