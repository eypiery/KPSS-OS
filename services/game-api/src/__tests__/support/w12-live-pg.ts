/**
 * W12-G / W12-H — Wave 12 live PostgreSQL 17 helper (WAVE12_EXECUTION_BRIEF §2 D-W12-13, §3.1 item 9).
 *
 *   W12_LIVE_PG_REQUIRED=1 W12_LIVE_PG_URL=<PG17 admin URL that may CREATE DATABASE> npx vitest run <file>
 *
 * - `W12_LIVE_PG_REQUIRED` unset -> callers SKIP their describe (`describe.skipIf(!W12_LIVE_PG_REQUIRED)`); that skip is
 *   not evidence.
 * - `W12_LIVE_PG_REQUIRED=1` -> a missing URL, unreachable server, or server older than 17 FAILS in `beforeAll`.
 * - Every call creates its OWN scratch database and `drop()` removes it.
 * - Never PGlite (concurrency proofs require real PG17 row/index locking).
 *
 * Env names intentionally do not end in `DATABASE_URL`, and this file sits under `__tests__/support/`.
 */

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { runGameMigrations } from "../../db/migrate.js";

export const W12_LIVE_PG_REQUIRED = process.env.W12_LIVE_PG_REQUIRED === "1";
export const W12_LIVE_PG_URL = process.env.W12_LIVE_PG_URL;

export interface GameScratchDatabase {
  readonly name: string;
  readonly url: string;
  readonly serverVersion: string;
  /** A pool on the scratch database with all game migrations (0001 + 0002 + 0003) applied. */
  readonly sql: Sql;
  /** Ends the pool and drops the scratch database. */
  drop(): Promise<void>;
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/**
 * Creates a scratch database on the live PG17 lane and applies the game migrations.
 * Fails (never skips) when `W12_LIVE_PG_URL` is missing, unreachable, or older than PG 17.
 */
export async function createGameScratchDatabase(prefix = "w12_game", poolMax = 30): Promise<GameScratchDatabase> {
  if (!W12_LIVE_PG_URL) {
    throw new Error("W12_LIVE_PG_REQUIRED=1 but W12_LIVE_PG_URL is not set");
  }
  const safePrefix = prefix.replace(/[^a-z0-9_]/gi, "_").toLowerCase();
  const admin = postgres(W12_LIVE_PG_URL, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  const name = `${safePrefix}_${randomBytes(4).toString("hex")}`;
  let serverVersion: string;
  try {
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    serverVersion = version;
    const major = Number(version.split(".")[0]);
    if (!(major >= 17)) {
      throw new Error(`W12 live-PG lane needs PostgreSQL >= 17, got ${version}`);
    }
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } catch (err) {
    await admin.end({ timeout: 2 });
    throw err;
  }

  const url = withDatabase(W12_LIVE_PG_URL, name);
  const sql = postgres(url, { max: poolMax, onnotice: () => undefined, prepare: false, connect_timeout: 10 });
  try {
    await runGameMigrations(sql);
  } catch (err) {
    await sql.end({ timeout: 2 });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end({ timeout: 2 });
    throw err;
  }

  return {
    name,
    url,
    serverVersion,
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
