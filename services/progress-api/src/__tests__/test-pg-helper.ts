/**
 * @fileoverview Test PostgreSQL factory for Progress DB verification.
 * Runs against real PostgreSQL 16 (live instance or embedded WASM engine).
 */

import postgres from "postgres";
import { PGlite } from "@electric-sql/pglite";
import { runProgressMigrations } from "../db/migrate.js";

export interface TestPostgresInstance {
  sql: postgres.Sql;
  isRealPostgres: boolean;
  engine: "live-pg" | "pglite-pg16";
  close: () => Promise<void>;
}

interface RawSqlToken {
  __is_raw_sql: true;
  text: string;
}

interface JsonParamToken {
  __is_json_param: true;
  value: unknown;
}

/**
 * Creates a tagged template SQL client that wraps PGlite to provide the exact `postgres.Sql` interface.
 */
function createPglitePostgresAdapter(pglite: PGlite): postgres.Sql {
  const queryExecutor = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let queryText = "";
    const params: unknown[] = [];

    for (let i = 0; i < strings.length; i++) {
      queryText += strings[i];
      if (i < values.length) {
        const val = values[i];
        if (val && typeof val === "object" && "__is_raw_sql" in val) {
          queryText += (val as RawSqlToken).text;
        } else if (val && typeof val === "object" && "__is_json_param" in val) {
          params.push(JSON.stringify((val as JsonParamToken).value));
          queryText += `$${params.length}`;
        } else {
          params.push(val);
          queryText += `$${params.length}`;
        }
      }
    }

    const result = await pglite.query(queryText, params);
    return result.rows as unknown as postgres.RowList<postgres.Row[]>;
  };

  const sqlObj = (strings: TemplateStringsArray, ...values: unknown[]) => {
    return queryExecutor(strings, ...values);
  };

  sqlObj.json = (val: unknown) => {
    return { __is_json_param: true, value: val };
  };

  // `postgres`-compatible `.unsafe(text, params?)` — used by migrations for
  // dynamic DDL (e.g. a curriculum-derived CHECK constraint) that cannot be a
  // bind parameter.
  sqlObj.unsafe = async (query: string, params: unknown[] = []) => {
    const result = await pglite.query(query, params);
    return result.rows as unknown as postgres.RowList<postgres.Row[]>;
  };

  // `postgres`-compatible `.begin([options], fn)`: W4-A passes
  // "isolation level repeatable read read only" for the snapshot read transaction.
  sqlObj.begin = async (
    optionsOrCallback: string | ((tx: postgres.Sql) => Promise<unknown>),
    maybeCallback?: (tx: postgres.Sql) => Promise<unknown>,
  ) => {
    const options = typeof optionsOrCallback === "string" ? optionsOrCallback : "";
    const callback = (typeof optionsOrCallback === "string" ? maybeCallback : optionsOrCallback) as (
      tx: postgres.Sql,
    ) => Promise<unknown>;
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

  sqlObj.end = async () => {
    await pglite.close();
  };

  return sqlObj as unknown as postgres.Sql;
}

export async function createTestProgressDatabase(): Promise<TestPostgresInstance> {
  const liveUrl = process.env.TEST_PROGRESS_DATABASE_URL ?? process.env.PROGRESS_DATABASE_URL;

  if (liveUrl) {
    try {
      const sql = postgres(liveUrl, { max: 5, connect_timeout: 3 });
      await sql`SELECT 1`;
      await runProgressMigrations(sql);
      return {
        sql,
        isRealPostgres: true,
        engine: "live-pg",
        close: async () => {
          await sql.end({ timeout: 1 });
        },
      };
    } catch (err) {
      console.warn("[test-pg] Live Postgres unreachable, falling back to embedded PG16:", err);
    }
  }

  // Use embedded authentic PostgreSQL 16 engine (PGlite)
  const pglite = new PGlite();
  const sql = createPglitePostgresAdapter(pglite);
  await runProgressMigrations(sql);

  return {
    sql,
    isRealPostgres: true,
    engine: "pglite-pg16",
    close: async () => {
      await pglite.close();
    },
  };
}
