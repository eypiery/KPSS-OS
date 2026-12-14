/**
 * W8-B — the ONE Wave 8 live PostgreSQL 17 lane helper of planner-api (WAVE8_EXECUTION_BRIEF T17; imported read-only by
 * W8-P and W8-T).
 *
 *   W8_LIVE_PG_REQUIRED=1 W8_PLANNER_LIVE_PG_URL=<PG17 admin URL that may CREATE DATABASE> npx vitest run <file>
 *
 * - `W8_LIVE_PG_REQUIRED` unset → callers SKIP their describe (`describe.skipIf(!W8_LIVE_PG_REQUIRED)`); that skip is
 *   evidence of nothing (the W8 evidence run sets the variable, and its gate fails on `skipped > 0`).
 * - `W8_LIVE_PG_REQUIRED=1` → a missing URL, an unreachable server or a server older than 17 FAILS (throws in the
 *   caller's `beforeAll`). Never a skip, never a PGlite fallback.
 * - Every call creates its OWN scratch database (the Planner migrations applied) and `drop()` removes it, so a test may
 *   drop a legacy CHECK on it without touching any other database.
 * - `test-pg-helper.ts` `createTestPlannerDatabase` is deliberately NOT used: it reads `TEST_PLANNER_DATABASE_URL` and
 *   silently falls back to PGlite, which hides snapshot, late-commit, cursor and lock bugs.
 *
 * The two variable names are the only ones this lane reads. They do not end in `DATABASE_URL` and this file sits under
 * `__tests__/`, so the governance owned-identifier list is unaffected.
 */

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { runPlannerMigrations } from "../../db/migrate.js";

export const W8_LIVE_PG_REQUIRED = process.env.W8_LIVE_PG_REQUIRED === "1";
export const W8_PLANNER_LIVE_PG_URL = process.env.W8_PLANNER_LIVE_PG_URL;

export interface PlannerScratchDatabase {
  readonly name: string;
  readonly url: string;
  /** A pool on the scratch database with the Planner schema applied. */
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
 * Creates a scratch database on the live PG17 lane and applies `runPlannerMigrations`. Fails (never skips) when the lane
 * is unusable. `prefix` must be a lowercase identifier.
 */
export async function createPlannerScratchDatabase(prefix = "w8_planner", poolMax = 10): Promise<PlannerScratchDatabase> {
  if (!W8_PLANNER_LIVE_PG_URL) {
    throw new Error("W8_LIVE_PG_REQUIRED=1 but W8_PLANNER_LIVE_PG_URL is not set");
  }
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(prefix)) throw new Error(`invalid scratch database prefix: ${prefix}`);
  const admin = postgres(W8_PLANNER_LIVE_PG_URL, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  const name = `${prefix}_${randomBytes(4).toString("hex")}`;
  try {
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    const major = Number(version.split(".")[0]);
    if (!(major >= 17)) throw new Error(`W8 live-PG lane needs PostgreSQL >= 17, got ${version}`);
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } catch (err) {
    await admin.end({ timeout: 2 });
    throw err;
  }

  const url = withDatabase(W8_PLANNER_LIVE_PG_URL, name);
  const pools: Sql[] = [];
  const connect = (max = poolMax): Sql => {
    const pool = postgres(url, { max, onnotice: () => undefined, connect_timeout: 10 });
    pools.push(pool);
    return pool;
  };
  const sql = connect(poolMax);
  try {
    await runPlannerMigrations(sql);
  } catch (err) {
    await Promise.allSettled(pools.map((p) => p.end({ timeout: 2 })));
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
