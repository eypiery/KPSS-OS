/**
 * W11-N `config.ts` tests (lands with the governance registration, D-W11-15):
 * - every new flag is OFF by default (`NOTIFICATIONS_DELIVERY_WORKER_ENABLED` unset → worker disabled; only "1"
 *   enables it);
 * - only the Notifications service's OWN identifiers are read: no fallback to `DATABASE_URL` or a sibling URL;
 * - production without the Notifications DB → `createNotificationsApp({ config: loadConfig() })` throws (fail closed);
 * - an unknown channel name in `NOTIFICATIONS_CHANNELS` fails closed.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createNotificationsApp } from "../app.js";
import { loadConfig, loadNotificationsDatabaseUrl } from "../config.js";

const KEYS = [
  "NOTIFICATIONS_DATABASE_URL",
  "TEST_NOTIFICATIONS_DATABASE_URL",
  "NOTIFICATIONS_DELIVERY_WORKER_ENABLED",
  "NOTIFICATIONS_CHANNELS",
  "NOTIFICATIONS_API_PORT",
  "NOTIFICATIONS_API_ENV",
  "NOTIFICATIONS_WORKER_MAX_ATTEMPTS",
  "PORT",
  "NODE_ENV",
  "DATABASE_URL",
  "SOCIAL_DATABASE_URL",
] as const;

/** Writable view (Next.js types make NODE_ENV read-only). */
const env = process.env as Record<string, string | undefined>;

describe("W11-N loadConfig (env loader, off by default)", () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of KEYS) {
      saved[k] = env[k];
      delete env[k];
    }
  });

  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete env[k];
      else env[k] = saved[k];
    }
  });

  it("defaults: worker off, both mock channels, port 3011, development, no database", () => {
    const config = loadConfig();
    expect(config.deliveryWorkerEnabled).toBe(false);
    expect(config.enabledChannels).toEqual(["mock-push", "mock-email"]);
    expect(config.port).toBe(3011);
    expect(config.environment).toBe("development");
    expect(config.databaseUrl).toBeUndefined();
    expect(config.worker.maxAttempts).toBe(5);
  });

  it("only NOTIFICATIONS_DELIVERY_WORKER_ENABLED=1 enables the worker", () => {
    for (const value of ["true", "yes", "0", ""]) {
      env.NOTIFICATIONS_DELIVERY_WORKER_ENABLED = value;
      expect(loadConfig().deliveryWorkerEnabled, value).toBe(false);
    }
    env.NOTIFICATIONS_DELIVERY_WORKER_ENABLED = "1";
    expect(loadConfig().deliveryWorkerEnabled).toBe(true);
  });

  it("reads only its own DB identifiers, never DATABASE_URL or a sibling service's URL", () => {
    env.DATABASE_URL = "postgres://core.invalid/core";
    env.SOCIAL_DATABASE_URL = "postgres://social.invalid/social";
    expect(loadNotificationsDatabaseUrl()).toBeUndefined();
    env.TEST_NOTIFICATIONS_DATABASE_URL = "postgres://test.invalid/notifications_test";
    expect(loadNotificationsDatabaseUrl()).toBe("postgres://test.invalid/notifications_test");
    env.NOTIFICATIONS_DATABASE_URL = "postgres://own.invalid/notifications";
    expect(loadConfig().databaseUrl).toBe("postgres://own.invalid/notifications");
  });

  it("production without the Notifications DB → the app factory throws (fail closed)", () => {
    env.NODE_ENV = "production";
    env.DATABASE_URL = "postgres://core.invalid/core";
    expect(() => createNotificationsApp({ config: loadConfig() })).toThrow(/required in production/);
  });

  it("an unknown channel fails closed", () => {
    env.NOTIFICATIONS_CHANNELS = "mock-push,sms";
    expect(() => loadConfig()).toThrow(/unknown channel/);
    env.NOTIFICATIONS_CHANNELS = "mock-email";
    expect(loadConfig().enabledChannels).toEqual(["mock-email"]);
  });
});
