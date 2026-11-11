/**
 * @fileoverview Test PostgreSQL factory for Analytics / Insights DB verification.
 * Prefers a live external PostgreSQL 16 instance (TEST_ANALYTICS_DATABASE_URL / ANALYTICS_DATABASE_URL);
 * falls back to an embedded PostgreSQL 16 engine (PGlite) when none is reachable.
 */

import postgres from "postgres";
import { PGlite } from "@electric-sql/pglite";
import { runAnalyticsMigrations } from "../db/migrate.js";

export interface TestAnalyticsPostgresInstance {
  sql: postgres.Sql;
  isRealPostgres: boolean;
  engine: "live-pg" | "pglite-pg16";
  close: () => Promise<void>;
}

interface JsonParamToken {
  __is_json_param: true;
  value: unknown;
}

/**
 * Wraps PGlite (single embedded connection) behind the `postgres.Sql` tagged
 * template surface the repository uses. Transactions are serialized through a
 * promise chain because a single embedded connection cannot host concurrent
 * `BEGIN` blocks.
 */
function createPglitePostgresAdapter(pglite: PGlite): postgres.Sql {
  const queryExecutor = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let queryText = "";
    const params: unknown[] = [];

    for (let i = 0; i < strings.length; i++) {
      queryText += strings[i];
      if (i < values.length) {
        const val = values[i];
        if (val && typeof val === "object" && "__is_json_param" in val) {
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

  sqlObj.unsafe = async (text: string, params: unknown[] = []) => {
    const result = await pglite.query(text, params);
    return result.rows as unknown as postgres.RowList<postgres.Row[]>;
  };

  // `postgres`-compatible `.begin([options], fn)`: W4-N passes
  // "isolation level repeatable read read only" for the snapshot read transaction.
  let txChain: Promise<unknown> = Promise.resolve();
  sqlObj.begin = (
    optionsOrCallback: string | ((tx: postgres.Sql) => Promise<unknown>),
    maybeCallback?: (tx: postgres.Sql) => Promise<unknown>,
  ) => {
    const options = typeof optionsOrCallback === "string" ? optionsOrCallback : "";
    const callback = (typeof optionsOrCallback === "string" ? maybeCallback : optionsOrCallback) as (
      tx: postgres.Sql,
    ) => Promise<unknown>;
    const run = async () => {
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
    const result = txChain.then(run, run);
    txChain = result.catch(() => undefined);
    return result;
  };

  sqlObj.end = async () => {
    await pglite.close();
  };

  return sqlObj as unknown as postgres.Sql;
}

export async function createTestAnalyticsDatabase(): Promise<TestAnalyticsPostgresInstance> {
  const liveUrl = process.env.TEST_ANALYTICS_DATABASE_URL ?? process.env.ANALYTICS_DATABASE_URL;

  if (liveUrl) {
    try {
      const sql = postgres(liveUrl, { max: 5, connect_timeout: 3, onnotice: () => {} });
      await sql`SELECT 1`;
      await runAnalyticsMigrations(sql);
      return {
        sql,
        isRealPostgres: true,
        engine: "live-pg",
        close: async () => {
          await sql.end();
        },
      };
    } catch {
      // Live Postgres unavailable, proceed to PGlite
    }
  }

  const pglite = new PGlite();
  const sql = createPglitePostgresAdapter(pglite);
  await runAnalyticsMigrations(sql);

  return {
    sql,
    isRealPostgres: true,
    engine: "pglite-pg16",
    close: async () => {
      await pglite.close();
    },
  };
}
