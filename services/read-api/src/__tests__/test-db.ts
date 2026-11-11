/**
 * @fileoverview TEST-ONLY database factories for the Read API suite.
 *
 *  - L4 store: a LIVE local PostgreSQL when `TEST_READ_API_DATABASE_URL` is set (the
 *    repository's `TEST_<SERVICE>_DATABASE_URL` convention), else an embedded PGlite.
 *  - Backbone transport DB: a LIVE local PostgreSQL when `EVENT_BACKBONE_DATABASE_URL` is
 *    set (a DISTINCT logical DB — never the L4 DB), else an embedded PGlite.
 *
 * The PGlite adapter is a single connection: it can NOT prove concurrency, REPEATABLE READ
 * across connections or real driver behaviour — the live lane exists for that, and the
 * concurrency tests are skipped (never silently green) without it. Local / disposable only:
 * never a provider or production database.
 */

import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import { runReadApiMigrations } from "../db/migrate.js";

export const LIVE_L4_URL = process.env.TEST_READ_API_DATABASE_URL;
export const LIVE_BACKBONE_URL = process.env.EVENT_BACKBONE_DATABASE_URL;
export const LIVE = Boolean(LIVE_L4_URL) && Boolean(LIVE_BACKBONE_URL);

interface RawToken {
  __is_raw_sql: true;
  text: string;
}
interface JsonToken {
  __is_json_param: true;
  value: unknown;
}

function createPgliteAdapter(pglite: PGlite): postgres.Sql {
  const exec = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = "";
    const params: unknown[] = [];
    for (let i = 0; i < strings.length; i++) {
      text += strings[i];
      if (i < values.length) {
        const v = values[i];
        if (v && typeof v === "object" && "__is_raw_sql" in v) text += (v as RawToken).text;
        else if (v && typeof v === "object" && "__is_json_param" in v) {
          params.push(JSON.stringify((v as JsonToken).value));
          text += `$${params.length}`;
        } else {
          params.push(v);
          text += `$${params.length}`;
        }
      }
    }
    const result = await pglite.query(text, params);
    return result.rows as unknown as postgres.RowList<postgres.Row[]>;
  };
  const sqlObj = (strings: TemplateStringsArray, ...values: unknown[]) => exec(strings, ...values);
  sqlObj.json = (value: unknown) => ({ __is_json_param: true, value });
  sqlObj.unsafe = async (query: string, params: unknown[] = []) => {
    const result = await pglite.query(query, params);
    return result.rows as unknown as postgres.RowList<postgres.Row[]>;
  };
  // `postgres`-compatible `.begin([options], fn)` over the single PGlite connection
  sqlObj.begin = async (
    optionsOrCallback: string | ((tx: postgres.Sql) => Promise<unknown>),
    maybeCallback?: (tx: postgres.Sql) => Promise<unknown>,
  ) => {
    const options = typeof optionsOrCallback === "string" ? optionsOrCallback : "";
    const callback = (typeof optionsOrCallback === "string" ? maybeCallback : optionsOrCallback) as (tx: postgres.Sql) => Promise<unknown>;
    await pglite.exec(options ? `BEGIN ${options}` : "BEGIN");
    try {
      const res = await callback(sqlObj as unknown as postgres.Sql);
      await pglite.exec("COMMIT");
      return res;
    } catch (err) {
      await pglite.exec("ROLLBACK");
      throw err;
    }
  };
  // `postgres`-compatible `.reserve()`: the single PGlite connection IS the reserved one (its session-level locks are the
  // adapter's), so `release()` returns nothing to a pool
  sqlObj.reserve = async () =>
    Object.assign((strings: TemplateStringsArray, ...values: unknown[]) => exec(strings, ...values), {
      json: sqlObj.json,
      unsafe: sqlObj.unsafe,
      begin: sqlObj.begin,
      release: () => undefined,
    });
  sqlObj.end = async () => {
    await pglite.close();
  };
  return sqlObj as unknown as postgres.Sql;
}

export interface TestDb {
  sql: postgres.Sql;
  engine: "live-pg" | "pglite";
  close: () => Promise<void>;
}

/** The L4 store with the real migration applied. */
export async function createTestL4Database(): Promise<TestDb> {
  if (LIVE_L4_URL) {
    const sql = postgres(LIVE_L4_URL, { max: 24, connect_timeout: 5, prepare: false });
    await sql`SELECT 1`;
    await runReadApiMigrations(sql);
    return { sql, engine: "live-pg", close: async () => void (await sql.end({ timeout: 2 })) };
  }
  const pglite = new PGlite();
  const sql = createPgliteAdapter(pglite);
  await runReadApiMigrations(sql);
  return { sql, engine: "pglite", close: async () => void (await pglite.close()) };
}

/**
 * W4-O: an EMPTY L4 store (NO migration applied) — a fresh PGlite, or on the live lane a fresh private schema (the
 * session's only search_path entry) that is dropped on close. Proves the read server never migrates.
 */
export async function createUnmigratedTestL4Database(): Promise<TestDb> {
  if (LIVE_L4_URL) {
    const schema = `w4o_unmigrated_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const admin = postgres(LIVE_L4_URL, { max: 1, connect_timeout: 5, prepare: false });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    const sql = postgres(LIVE_L4_URL, { max: 4, connect_timeout: 5, prepare: false, connection: { search_path: schema } });
    return {
      sql,
      engine: "live-pg",
      close: async () => {
        await sql.end({ timeout: 2 });
        await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
        await admin.end({ timeout: 2 });
      },
    };
  }
  const pglite = new PGlite();
  return { sql: createPgliteAdapter(pglite), engine: "pglite", close: async () => void (await pglite.close()) };
}

/**
 * The accepted Node backbone transport schema, as the reader depends on it. It is pinned to the
 * producers' own DDL (Progress, Planner, Exams (W4-M) and Analytics (W4-N); W4-L D1: envelope bound 262 144 bytes) by
 * `backbone-reader.test.ts` (which reads those files as TEXT — nothing is imported from `progress-api` / `planner-api` /
 * `exams-api` / `analytics-api`).
 */
export const BACKBONE_TRANSPORT_DDL = [
  `CREATE SCHEMA IF NOT EXISTS event_backbone`,
  `CREATE TABLE IF NOT EXISTS event_backbone.messages (
      event_id UUID PRIMARY KEY,
      event_type TEXT NOT NULL,
      contract_version TEXT NOT NULL,
      producer TEXT NOT NULL,
      aggregate_type TEXT,
      aggregate_id TEXT,
      envelope JSONB NOT NULL,
      envelope_hash TEXT NOT NULL,
      published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT chk_backbone_envelope_size CHECK (pg_column_size(envelope) <= 262144)
  )`,
  `ALTER TABLE event_backbone.messages
      DROP CONSTRAINT IF EXISTS chk_backbone_envelope_size,
      ADD CONSTRAINT chk_backbone_envelope_size CHECK (pg_column_size(envelope) <= 262144)`,
  `CREATE INDEX IF NOT EXISTS idx_backbone_messages_published_at ON event_backbone.messages (published_at, event_id)`,
  `CREATE TABLE IF NOT EXISTS event_backbone.consumer_receipts (
      consumer_name TEXT NOT NULL,
      event_id UUID NOT NULL,
      processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (consumer_name, event_id)
  )`,
];

export async function createTestBackboneDatabase(): Promise<TestDb> {
  if (LIVE_BACKBONE_URL) {
    const sql = postgres(LIVE_BACKBONE_URL, { max: 8, connect_timeout: 5, prepare: false });
    await sql`SELECT 1`;
    for (const ddl of BACKBONE_TRANSPORT_DDL) await sql.unsafe(ddl);
    return { sql, engine: "live-pg", close: async () => void (await sql.end({ timeout: 2 })) };
  }
  const pglite = new PGlite();
  const sql = createPgliteAdapter(pglite);
  for (const ddl of BACKBONE_TRANSPORT_DDL) await sql.unsafe(ddl);
  return { sql, engine: "pglite", close: async () => void (await pglite.close()) };
}
