/**
 * @fileoverview W11-N — environment loader for the Notifications API and its delivery worker.
 *
 * Physical isolation: this is the ONLY file that names the Notifications service's own database identifier
 * (`NOTIFICATIONS_DATABASE_URL` / `TEST_NOTIFICATIONS_DATABASE_URL`). It never falls back to `DATABASE_URL` or any
 * sibling service's URL. It lands in the same working-tree change as the Node governance registration of that
 * identifier (D-W11-15).
 *
 * Everything new is OFF by default: the worker runs only with `NOTIFICATIONS_DELIVERY_WORKER_ENABLED=1`.
 */

import {
  DEFAULT_WORKER_SETTINGS,
  NOTIFICATIONS_DEFAULT_PORT,
  NOTIFICATIONS_SERVICE_NAME,
  parseEnabledChannels,
  parsePositiveInt,
  type NotificationsApiConfig,
} from "./app-config.js";

/** The Notifications DB URL from the environment (own identifiers only), or undefined. */
export function loadNotificationsDatabaseUrl(): string | undefined {
  const url = process.env.NOTIFICATIONS_DATABASE_URL ?? process.env.TEST_NOTIFICATIONS_DATABASE_URL;
  return url && url.trim().length > 0 ? url : undefined;
}

export function loadConfig(): NotificationsApiConfig {
  const envStr = process.env.NODE_ENV ?? process.env.NOTIFICATIONS_API_ENV ?? "development";
  const environment: NotificationsApiConfig["environment"] =
    envStr === "production" ? "production" : envStr === "test" ? "test" : "development";

  return {
    serviceName: NOTIFICATIONS_SERVICE_NAME,
    port: parsePositiveInt(process.env.NOTIFICATIONS_API_PORT ?? process.env.PORT, NOTIFICATIONS_DEFAULT_PORT),
    environment,
    databaseUrl: loadNotificationsDatabaseUrl(),
    deliveryWorkerEnabled: process.env.NOTIFICATIONS_DELIVERY_WORKER_ENABLED === "1",
    enabledChannels: parseEnabledChannels(process.env.NOTIFICATIONS_CHANNELS),
    worker: {
      pollIntervalMs: parsePositiveInt(process.env.NOTIFICATIONS_WORKER_POLL_MS, DEFAULT_WORKER_SETTINGS.pollIntervalMs),
      batchSize: parsePositiveInt(process.env.NOTIFICATIONS_WORKER_BATCH_SIZE, DEFAULT_WORKER_SETTINGS.batchSize),
      leaseMs: parsePositiveInt(process.env.NOTIFICATIONS_WORKER_LEASE_MS, DEFAULT_WORKER_SETTINGS.leaseMs),
      maxAttempts: parsePositiveInt(process.env.NOTIFICATIONS_WORKER_MAX_ATTEMPTS, DEFAULT_WORKER_SETTINGS.maxAttempts),
    },
  };
}
