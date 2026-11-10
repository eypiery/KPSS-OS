/**
 * @fileoverview Test PostgreSQL factory for Study Planner DB verification.
 * Prefers a live external PostgreSQL 16 instance (TEST_PLANNER_DATABASE_URL);
 * falls back to an embedded PostgreSQL 16 engine (PGlite) when none is reachable.
 */

import postgres from "postgres";
import { PGlite } from "@electric-sql/pglite";
import { runPlannerMigrations } from "../db/migrate.js";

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
 * Wraps PGlite (single embedded connection) behind the `postgres.Sql` tagged
 * template surface the repository uses. Transactions are serialized through a
 * promise chain because a single embedded connection cannot host concurrent
 * `BEGIN` blocks — this models the advisory-lock serialization that a real
 * pooled Postgres provides for `ensureProvisioned`.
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
        } else if (Array.isArray(val) && queryText.trim().endsWith("ANY(")) {
          params.push(val);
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

  sqlObj.unsafe = async (text: string) => {
    const result = await pglite.query(text, []);
    return result.rows as unknown as postgres.RowList<postgres.Row[]>;
  };

  let txChain: Promise<unknown> = Promise.resolve();
  // `postgres`-compatible `.begin([options], fn)`: W4-L passes
  // "isolation level repeatable read read only" for the snapshot read transaction.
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

export async function createTestPlannerDatabase(): Promise<TestPostgresInstance> {
  const liveUrl = process.env.TEST_PLANNER_DATABASE_URL ?? process.env.PLANNER_DATABASE_URL;

  if (liveUrl) {
    try {
      const sql = postgres(liveUrl, { max: 5, connect_timeout: 3, onnotice: () => {} });
      await sql`SELECT 1`;
      await runPlannerMigrations(sql);
      return {
        sql,
        isRealPostgres: true,
        engine: "live-pg",
        close: async () => {
          await sql.end({ timeout: 1 });
        },
      };
    } catch (err) {
      process.stdout.write(
        `[test-pg] Live Postgres unreachable, falling back to embedded PG16: ${String(err)}\n`,
      );
    }
  }

  const pglite = new PGlite();
  await pglite.waitReady;
  const sql = createPglitePostgresAdapter(pglite);
  await runPlannerMigrations(sql);

  return {
    sql,
    isRealPostgres: false,
    engine: "pglite-pg16",
    close: async () => {
      await pglite.close();
    },
  };
}
