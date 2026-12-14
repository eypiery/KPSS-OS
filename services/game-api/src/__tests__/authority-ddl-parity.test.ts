/**
 * W12-G test 7 — migration `0003_realtime_ownership.sql` and its inline mirror in `src/db/migrate.ts` must match
 * statement-for-statement and produce identical columns, constraints, and partial unique index
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-4/5, §4 "W12-G" test 7; precedent `finalize-ddl-parity.test.ts`).
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import type postgres from "postgres";
import { runGameMigrations } from "../db/migrate.js";

const MIGRATIONS_DIR = new URL("../../db/migrations/", import.meta.url);
const SQL_0001 = readFileSync(new URL("0001_initial_game_schema.sql", MIGRATIONS_DIR), "utf8");
const SQL_0002 = readFileSync(new URL("0002_finalization_and_outbox.sql", MIGRATIONS_DIR), "utf8");
const SQL_0003 = readFileSync(new URL("0003_realtime_ownership.sql", MIGRATIONS_DIR), "utf8");
const MIGRATE_TS = readFileSync(new URL("../db/migrate.ts", import.meta.url), "utf8");

function normalizeStatements(sql: string): string[] {
  return sql
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n")
    .split(";")
    .map((stmt) => stmt.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim())
    .filter((stmt) => stmt.length > 0);
}

function inline0003Block(): string {
  const begin = MIGRATE_TS.indexOf("--- 0003_realtime_ownership BEGIN");
  const end = MIGRATE_TS.indexOf("--- 0003_realtime_ownership END");
  expect(begin, "0003 BEGIN marker present").toBeGreaterThan(0);
  expect(end, "0003 END marker present").toBeGreaterThan(begin);
  const block = MIGRATE_TS.slice(begin, end);
  const bodies = [...block.matchAll(/tx`([\s\S]*?)`/g)].map((m) => m[1]!);
  expect(bodies.length).toBeGreaterThan(0);
  expect(bodies.join("\n")).not.toContain("${");
  return bodies.join("\n");
}

function pgliteSql(db: PGlite): postgres.Sql {
  const run = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = "";
    strings.forEach((s, i) => {
      text += s + (i < values.length ? `$${i + 1}` : "");
    });
    return (await db.query(text, values)).rows;
  };
  const sql = run as unknown as postgres.Sql & Record<string, unknown>;
  (sql as Record<string, unknown>).begin = async (cb: (tx: postgres.Sql) => Promise<unknown>) => {
    await db.exec("BEGIN");
    try {
      const r = await cb(sql);
      await db.exec("COMMIT");
      return r;
    } catch (err) {
      await db.exec("ROLLBACK");
      throw err;
    }
  };
  return sql;
}

async function describeGameSessionsSchema(db: PGlite): Promise<unknown> {
  const columns = await db.query(
    `SELECT table_name, column_name, data_type, character_maximum_length, is_nullable, column_default
       FROM information_schema.columns WHERE table_name = 'game_sessions' ORDER BY ordinal_position`
  );
  const constraints = await db.query(
    `SELECT c.conrelid::regclass::text AS table_name, c.conname, c.contype, pg_get_constraintdef(c.oid) AS def
       FROM pg_constraint c WHERE c.conrelid::regclass::text = 'game_sessions' ORDER BY 1, 2`
  );
  const indexes = await db.query(
    `SELECT tablename, indexname, indexdef FROM pg_indexes WHERE tablename = 'game_sessions' ORDER BY 1, 2`
  );
  return { columns: columns.rows, constraints: constraints.rows, indexes: indexes.rows };
}

describe("W12-G test 7 — migration 0003 parity (SQL file <-> migrate.ts inline DDL)", () => {
  it("the inline 0003 block is statement-for-statement equal to db/migrations/0003_realtime_ownership.sql", () => {
    const fromFile = normalizeStatements(SQL_0003);
    const fromInline = normalizeStatements(inline0003Block());
    expect(fromFile.length).toBe(3);
    expect(fromInline).toEqual(fromFile);
  });

  it("0003 DDL declares authority CHECK ('user','realtime'), nullable reserve_request_id, and partial unique index", () => {
    const text = normalizeStatements(SQL_0003).join("\n");
    expect(text).toContain("ADD COLUMN IF NOT EXISTS authority TEXT NOT NULL DEFAULT 'user'");
    expect(text).toContain("CHECK (authority IN ('user', 'realtime'))");
    expect(text).toContain("ADD COLUMN IF NOT EXISTS reserve_request_id UUID NULL");
    expect(text).toContain(
      "CREATE UNIQUE INDEX IF NOT EXISTS uq_game_sessions_user_reserve_request ON game_sessions(user_id, reserve_request_id) WHERE reserve_request_id IS NOT NULL"
    );
  });

  it("SQL files (0001+0002+0003) equal runGameMigrations and pre-0003 rows read as authority = 'user'", async () => {
    const fromFiles = new PGlite();
    const fromRunner = new PGlite();
    const pre0003Id = randomUUID();
    const userId = randomUUID();
    try {
      await fromFiles.exec(SQL_0001);
      await fromFiles.exec(SQL_0002);
      // Insert a pre-0003 row before applying 0003
      await fromFiles.query(
        `INSERT INTO game_sessions (id, user_id, mode, scope, scope_label, status, items, expires_at)
         VALUES ($1, $2, 'hizli-tur', '{"mode":"karisik"}'::jsonb, 'Karışık Soru Turu', 'active', '[]'::jsonb, NOW() + INTERVAL '30 minutes')`,
        [pre0003Id, userId]
      );
      await fromFiles.exec(SQL_0003);

      await runGameMigrations(pgliteSql(fromRunner));
      // Idempotent second run
      await runGameMigrations(pgliteSql(fromRunner));

      const schemaFiles = await describeGameSessionsSchema(fromFiles);
      const schemaRunner = await describeGameSessionsSchema(fromRunner);
      expect(schemaRunner).toEqual(schemaFiles);

      const preRow = await fromFiles.query<{ authority: string; reserve_request_id: string | null }>(
        `SELECT authority, reserve_request_id FROM game_sessions WHERE id = $1`,
        [pre0003Id]
      );
      expect(preRow.rows).toEqual([{ authority: "user", reserve_request_id: null }]);
    } finally {
      await fromFiles.close();
      await fromRunner.close();
    }
  });
});
