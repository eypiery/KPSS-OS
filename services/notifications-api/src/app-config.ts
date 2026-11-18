/**
 * @fileoverview W11-N — the Notifications API configuration SHAPE and its static defaults. Reads no environment.
 *
 * The environment loader is `config.ts` (`loadConfig()`), the ONLY file that names `NOTIFICATIONS_DATABASE_URL`
 * (D-W11-15: it lands in the same working-tree change as the Node governance registration of that identifier).
 * Everything here is pure, so the app factory, the worker and the tests depend on the shape, never on `process.env`.
 *
 * Everything new is OFF by default: `deliveryWorkerEnabled` is false unless `NOTIFICATIONS_DELIVERY_WORKER_ENABLED=1`.
 */

import { NOTIFICATION_CHANNELS, type NotificationChannel } from "./domain/types.js";

export type NotificationsEnvironment = "development" | "test" | "production";

export interface NotificationsApiConfig {
  serviceName: string;
  port: number;
  environment: NotificationsEnvironment;
  /** The Notifications service's OWN database (`NOTIFICATIONS_DATABASE_URL`). Absent → fail closed in production. */
  databaseUrl?: string;
  /** `NOTIFICATIONS_DELIVERY_WORKER_ENABLED=1` only. The HTTP app never starts the worker. */
  deliveryWorkerEnabled: boolean;
  /** Channels a newly recorded notification gets one delivery for (v1: the mock adapters only, D-W11-14). */
  enabledChannels: readonly NotificationChannel[];
  /** Delivery worker tuning (clamped by the worker). */
  worker: {
    pollIntervalMs: number;
    batchSize: number;
    leaseMs: number;
    maxAttempts: number;
  };
}

export const NOTIFICATIONS_SERVICE_NAME = "kpss-notifications-api" as const;
/** The next free service port at W11-N (3001–3010 are taken; recorded in WAVE11 §7). */
export const NOTIFICATIONS_DEFAULT_PORT = 3011 as const;

export const DEFAULT_WORKER_SETTINGS: NotificationsApiConfig["worker"] = {
  pollIntervalMs: 1_000,
  batchSize: 10,
  leaseMs: 30_000,
  maxAttempts: 5,
};

/** Static defaults merged with an explicit partial config (no environment access). */
export function resolveNotificationsConfig(partial: Partial<NotificationsApiConfig> = {}): NotificationsApiConfig {
  return {
    serviceName: partial.serviceName ?? NOTIFICATIONS_SERVICE_NAME,
    port: partial.port ?? NOTIFICATIONS_DEFAULT_PORT,
    environment: partial.environment ?? "development",
    databaseUrl: partial.databaseUrl,
    deliveryWorkerEnabled: partial.deliveryWorkerEnabled ?? false,
    enabledChannels: partial.enabledChannels ?? NOTIFICATION_CHANNELS,
    worker: { ...DEFAULT_WORKER_SETTINGS, ...(partial.worker ?? {}) },
  };
}

/** Parses a comma-separated channel list; unknown names fail closed (throw), an empty list is rejected. */
export function parseEnabledChannels(raw: string | undefined): readonly NotificationChannel[] {
  if (raw === undefined || raw.trim() === "") return NOTIFICATION_CHANNELS;
  const names = raw.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
  const unknown = names.filter((n) => !(NOTIFICATION_CHANNELS as readonly string[]).includes(n));
  if (unknown.length > 0) {
    throw new Error(`notifications config: unknown channel(s) ${unknown.join(", ")}; known: ${NOTIFICATION_CHANNELS.join(", ")}`);
  }
  const unique = [...new Set(names)] as NotificationChannel[];
  if (unique.length === 0) throw new Error("notifications config: at least one channel must be enabled");
  return unique;
}

/** A positive integer env value, or the default when absent / not a positive integer. */
export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}
