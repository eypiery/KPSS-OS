/**
 * @fileoverview W4-N — test factory for the shared event backbone DB (mirror of the Progress
 * `test-backbone-helper.ts`). Mirrors
 * `test-pg-helper.ts`: a live PostgreSQL via `EVENT_BACKBONE_DATABASE_URL` when
 * set (a DISTINCT logical DB — never the Analytics DB), else a fresh embedded
 * PGlite. Transport-only schema.
 */

import postgres from "postgres";
import { PGlite } from "@electric-sql/pglite";
import { runEventBackboneMigrations } from "../events/backbone-migrate.js";

export interface TestBackboneInstance {
  sql: postgres.Sql;
  isRealPostgres: boolean;
  engine: "live-pg" | "pglite";
  close: () => Promise<void>;
}

interface RawSqlToken {
  __is_raw_sql: true;
  text: string;
}

/** Minimal `postgres.Sql`-compatible adapter over PGlite (same shape as test-pg-helper). */
function createPgliteAdapter(pglite: PGlite): postgres.Sql {
  const exec = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = "";
    const params: unknown[] = [];
    for (let i = 0; i < strings.length; i++) {
      text += strings[i];
      if (i < values.length) {
        const v = values[i];
        if (v && typeof v === "object" && "__is_raw_sql" in v) {
          text += (v as RawSqlToken).text;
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
  sqlObj.json = (val: unknown) => val;
  sqlObj.unsafe = async (query: string, params: unknown[] = []) => {
    const result = await pglite.query(query, params);
    return result.rows as unknown as postgres.RowList<postgres.Row[]>;
  };
  sqlObj.begin = async (callback: (tx: postgres.Sql) => Promise<unknown>) => {
    await pglite.exec("BEGIN");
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

export async function createTestEventBackbone(): Promise<TestBackboneInstance> {
  const url = process.env.EVENT_BACKBONE_DATABASE_URL;
  if (url) {
    try {
      const sql = postgres(url, { max: 4, connect_timeout: 3, prepare: false });
      await sql`SELECT 1`;
      await runEventBackboneMigrations(sql);
      return {
        sql,
        isRealPostgres: true,
        engine: "live-pg",
        close: async () => {
          await sql.end({ timeout: 1 });
        },
      };
    } catch (err) {
      console.warn("[test-backbone] EVENT_BACKBONE_DATABASE_URL unreachable, falling back to PGlite:", err);
    }
  }
  const pglite = new PGlite();
  const sql = createPgliteAdapter(pglite);
  await runEventBackboneMigrations(sql);
  return {
    sql,
    isRealPostgres: true,
    engine: "pglite",
    close: async () => {
      await pglite.close();
    },
  };
}
