/**
 * W7-B — the ONE Wave 7 live PostgreSQL 17 lane helper of progress-api (WAVE7_EXECUTION_BRIEF T17; imported read-only
 * by W7-P and W7-T in R2).
 *
 *   W7_LIVE_PG_REQUIRED=1 W7_PROGRESS_LIVE_PG_URL=<PG17 admin URL that may CREATE DATABASE> npx vitest run <file>
 *
 * - `W7_LIVE_PG_REQUIRED` unset → callers SKIP their describe (`describe.skipIf(!W7_LIVE_PG_REQUIRED)`); that skip is
 *   evidence of nothing.
 * - `W7_LIVE_PG_REQUIRED=1` → a missing URL, an unreachable server or a server older than 17 FAILS (throws in the
 *   caller's `beforeAll`). Never a skip, never a PGlite fallback.
 * - Every call creates its OWN scratch database (the Progress migrations applied) and `drop()` removes it.
 * - `test-pg-helper.ts` `createTestProgressDatabase` is deliberately NOT used: it reads `TEST_PROGRESS_DATABASE_URL`
 *   and silently falls back to PGlite, which hides snapshot, late-commit and concurrency bugs.
 *
 * The two variable names are the only ones this lane reads. They do not end in `DATABASE_URL` and this file sits under
 * `__tests__/`, so the governance owned-identifier list is unaffected.
 */

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { runProgressMigrations } from "../../db/migrate.js";

export const W7_LIVE_PG_REQUIRED = process.env.W7_LIVE_PG_REQUIRED === "1";
export const W7_PROGRESS_LIVE_PG_URL = process.env.W7_PROGRESS_LIVE_PG_URL;

export interface ProgressScratchDatabase {
  readonly name: string;
  readonly url: string;
  /** A pool on the scratch database with the Progress schema applied. */
  readonly sql: Sql;
  /** Opens one more independent pool on the same scratch database (for concurrent-writer proofs). */
  connect(poolMax?: number): Sql;
  /** Ends every pool this helper opened and drops the scratch database. */
  drop(): Promise<void>;
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/**
 * Creates a scratch database on the live PG17 lane and applies `runProgressMigrations`. Fails (never skips) when the lane
 * is unusable. `prefix` must be a lowercase identifier.
 */
export async function createProgressScratchDatabase(prefix = "w7_progress", poolMax = 10): Promise<ProgressScratchDatabase> {
  if (!W7_PROGRESS_LIVE_PG_URL) {
    throw new Error("W7_LIVE_PG_REQUIRED=1 but W7_PROGRESS_LIVE_PG_URL is not set");
  }
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(prefix)) throw new Error(`invalid scratch database prefix: ${prefix}`);
  const admin = postgres(W7_PROGRESS_LIVE_PG_URL, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  const name = `${prefix}_${randomBytes(4).toString("hex")}`;
  try {
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    const major = Number(version.split(".")[0]);
    if (!(major >= 17)) throw new Error(`W7 live-PG lane needs PostgreSQL >= 17, got ${version}`);
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } catch (err) {
    await admin.end({ timeout: 2 });
    throw err;
  }

  const url = withDatabase(W7_PROGRESS_LIVE_PG_URL, name);
  const pools: Sql[] = [];
  const connect = (max = poolMax): Sql => {
    const pool = postgres(url, { max, onnotice: () => undefined, connect_timeout: 10 });
    pools.push(pool);
    return pool;
  };
  const sql = connect(poolMax);
  try {
    await runProgressMigrations(sql);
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
    connect,
    async drop() {
      await Promise.allSettled(pools.map((p) => p.end({ timeout: 5 })));
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    },
  };
}
