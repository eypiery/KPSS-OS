/**
 * W11-N test (7), live PostgreSQL 17: `npx tsx scripts/migrate-service-db.ts notifications` applies the Notifications
 * schema (a second run is a no-op), and refuses without the Notifications DB URL (no fallback to `DATABASE_URL`).
 * Lands with the `migrate-service-db.ts` runner hunk (D-W11-15).
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=<PG17 admin URL> npx vitest run <this file>
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  W11_LIVE_PG_REQUIRED,
  createNotificationsScratchDatabase,
  type NotificationsScratchDatabase,
} from "./support/w11-live-pg.js";

const ROOT = path.resolve(__dirname, "../../../..");

function runMigrateCli(env: NodeJS.ProcessEnv) {
  return spawnSync("npx", ["tsx", "scripts/migrate-service-db.ts", "notifications"], {
    cwd: ROOT,
    env,
    encoding: "utf-8",
    shell: process.platform === "win32",
    timeout: 120_000,
  });
}

describe.skipIf(!W11_LIVE_PG_REQUIRED)("W11-N migrate-service-db notifications (live PG17)", () => {
  let db: NotificationsScratchDatabase;

  beforeAll(async () => {
    db = await createNotificationsScratchDatabase("w11n_migcli", 2, { migrate: false });
  }, 60_000);

  afterAll(async () => {
    await db?.drop();
  });

  it("applies the schema through the platform-deterministic wrapper, twice", async () => {
    const env: NodeJS.ProcessEnv = { ...process.env, NOTIFICATIONS_DATABASE_URL: db.url, NODE_ENV: "development" };
    delete env.TEST_NOTIFICATIONS_DATABASE_URL;
    const first = runMigrateCli(env);
    expect(first.status, `${first.stdout}\n${first.stderr}`).toBe(0);
    expect(first.stdout).toContain("[migrate-service-db] notifications: schema applied.");
    const second = runMigrateCli(env);
    expect(second.status, `${second.stdout}\n${second.stderr}`).toBe(0);

    const tables = await db.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name LIKE 'notification%' ORDER BY table_name`;
    expect(tables.map((t) => t.table_name)).toEqual([
      "notification_dead_letters",
      "notification_deliveries",
      "notification_records",
    ]);
  }, 180_000);

  it("refuses to run without the Notifications DB URL (no fallback to DATABASE_URL)", () => {
    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: "postgres://core.invalid/core", NODE_ENV: "development" };
    delete env.NOTIFICATIONS_DATABASE_URL;
    delete env.TEST_NOTIFICATIONS_DATABASE_URL;
    const run = runMigrateCli(env);
    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/Notifications database URL is not set/);
  }, 180_000);
});
