/**
 * W11-N — notifications-api's Wave 11 live PostgreSQL 17 helper (WAVE11_EXECUTION_BRIEF §3.1 item 7).
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=<PG17 admin URL that may CREATE DATABASE> npx vitest run <file>
 *
 * - `W11_LIVE_PG_REQUIRED` unset → callers SKIP their describe (`describe.skipIf(!W11_LIVE_PG_REQUIRED)`); that skip is
 *   evidence of nothing.
 * - `W11_LIVE_PG_REQUIRED=1` → a missing URL, an unreachable server or a server older than 17 FAILS in `beforeAll`.
 * - Every call creates its OWN scratch database and the returned `drop()` removes it.
 * - Never PGlite (it hides concurrency bugs); the existing `test-pg-helper.ts` silently falls back to PGlite and is not
 *   used by any Wave 11 concurrency test.
 *
 * The variable names do not end in `DATABASE_URL` and this file sits under `__tests__/`, so the governance
 * owned-identifier list is unaffected. W11-R's notifications-api tests may import this helper read-only.
 */

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { runNotificationsMigrations } from "../../db/migrate.js";

export const W11_LIVE_PG_REQUIRED = process.env.W11_LIVE_PG_REQUIRED === "1";
export const W11_LIVE_PG_URL = process.env.W11_LIVE_PG_URL;

export interface NotificationsScratchDatabase {
  readonly name: string;
  readonly url: string;
  /** A pool on the scratch database with the notifications schema applied. */
  readonly sql: Sql;
  /** Ends the pool and drops the scratch database. */
  drop(): Promise<void>;
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/** Creates a scratch database on the live PG17 lane and applies the notifications migrations. Fails (never skips) when unusable. */
export async function createNotificationsScratchDatabase(
  prefix = "w11n_notif",
  poolMax = 30,
  options: { migrate?: boolean } = {}
): Promise<NotificationsScratchDatabase> {
  if (!W11_LIVE_PG_URL) {
    throw new Error("W11_LIVE_PG_REQUIRED=1 but W11_LIVE_PG_URL is not set");
  }
  const admin = postgres(W11_LIVE_PG_URL, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  const name = `${prefix}_${randomBytes(4).toString("hex")}`;
  try {
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    const major = Number(version.split(".")[0]);
    if (!(major >= 17)) throw new Error(`W11 live-PG lane needs PostgreSQL >= 17, got ${version}`);
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } catch (err) {
    await admin.end({ timeout: 2 });
    throw err;
  }

  const url = withDatabase(W11_LIVE_PG_URL, name);
  const sql = postgres(url, { max: poolMax, onnotice: () => undefined, prepare: false, connect_timeout: 10 });
  try {
    if (options.migrate !== false) await runNotificationsMigrations(sql);
  } catch (err) {
    await sql.end({ timeout: 2 });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end({ timeout: 2 });
    throw err;
  }

  return {
    name,
    url,
    sql,
    async drop() {
      await sql.end({ timeout: 5 });
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    },
  };
}
