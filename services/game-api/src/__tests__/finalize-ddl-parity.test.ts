/**
 * W11-G — migration `0002_finalization_and_outbox.sql` and its inline mirror in `src/db/migrate.ts` must stay equal
 * (WAVE11_EXECUTION_BRIEF §4 W11-G "Migration 0002").
 *
 * Two independent proofs:
 *  1. textual — the normalized statements of the SQL file equal the normalized statements between the
 *     `0002_finalization_and_outbox BEGIN/END` markers of `migrate.ts`, in order;
 *  2. structural — a database built from the SQL files (0001 + 0002) and one built by `runGameMigrations` expose the
 *     same columns, constraints and indexes for the 0002 tables (embedded PG engine; no concurrency involved).
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type postgres from "postgres";
import { runGameMigrations } from "../db/migrate.js";

const MIGRATIONS_DIR = new URL("../../db/migrations/", import.meta.url);
const SQL_0001 = readFileSync(new URL("0001_initial_game_schema.sql", MIGRATIONS_DIR), "utf8");
const SQL_0002 = readFileSync(new URL("0002_finalization_and_outbox.sql", MIGRATIONS_DIR), "utf8");
const MIGRATE_TS = readFileSync(new URL("../db/migrate.ts", import.meta.url), "utf8");

const TABLES_0002 = ["game_session_finalizations", "game_outbox"];

function normalizeStatements(sql: string): string[] {
  return sql
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n")
    .split(";")
    .map((stmt) => stmt.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim())
    .filter((stmt) => stmt.length > 0);
}

function inlineBlock(): string {
  const begin = MIGRATE_TS.indexOf("--- 0002_finalization_and_outbox BEGIN");
  const end = MIGRATE_TS.indexOf("--- 0002_finalization_and_outbox END");
  expect(begin, "BEGIN marker present").toBeGreaterThan(0);
  expect(end, "END marker present").toBeGreaterThan(begin);
  const block = MIGRATE_TS.slice(begin, end);
  const bodies = [...block.matchAll(/tx`([\s\S]*?)`/g)].map((m) => m[1]!);
  expect(bodies.length).toBeGreaterThan(0);
  // A `${…}` interpolation would make the inline DDL diverge from a static SQL file.
  expect(bodies.join("\n")).not.toContain("${");
  return bodies.join("\n");
}

/** A minimal tagged-template adapter so `runGameMigrations` can run on PGlite. */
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

async function describeSchema(db: PGlite): Promise<unknown> {
  const columns = await db.query(
    `SELECT table_name, column_name, data_type, character_maximum_length, is_nullable, column_default
       FROM information_schema.columns WHERE table_name = ANY($1) ORDER BY table_name, ordinal_position`,
    [TABLES_0002]
  );
  const constraints = await db.query(
    `SELECT c.conrelid::regclass::text AS table_name, c.conname, c.contype, pg_get_constraintdef(c.oid) AS def
       FROM pg_constraint c WHERE c.conrelid::regclass::text = ANY($1) ORDER BY 1, 2`,
    [TABLES_0002]
  );
  const indexes = await db.query(
    `SELECT tablename, indexname, indexdef FROM pg_indexes WHERE tablename = ANY($1) ORDER BY 1, 2`,
    [TABLES_0002]
  );
  return { columns: columns.rows, constraints: constraints.rows, indexes: indexes.rows };
}

describe("W11-G migration 0002 parity (SQL file ↔ migrate.ts inline DDL)", () => {
  it("the inline 0002 block is statement-for-statement equal to db/migrations/0002_finalization_and_outbox.sql", () => {
    const fromFile = normalizeStatements(SQL_0002);
    const fromInline = normalizeStatements(inlineBlock());
    expect(fromFile.length).toBe(3);
    expect(fromInline).toEqual(fromFile);
  });

  it("the 0002 DDL carries the specified columns and the 8 192-byte envelope CHECK", () => {
    const text = normalizeStatements(SQL_0002).join("\n");
    expect(text).toContain("session_id UUID PRIMARY KEY REFERENCES game_sessions(id)");
    expect(text).toContain("finalization_version INTEGER NOT NULL");
    expect(text).toContain("CHECK (finalization_version > 0)");
    expect(text).toContain("evidence_digest CHAR(64) NOT NULL");
    expect(text).toContain("source VARCHAR(24) NOT NULL");
    expect(text).toContain("committed_at TIMESTAMPTZ NOT NULL");
    expect(text).toContain("event_id UUID NOT NULL UNIQUE");
    expect(text).toContain("CHECK (pg_column_size(envelope) <= 8192)");
    expect(text).toContain("published_at TIMESTAMPTZ");
  });

  it("a database built from the SQL files equals one built by runGameMigrations (0002 tables)", async () => {
    const fromFiles = new PGlite();
    const fromRunner = new PGlite();
    try {
      await fromFiles.exec(SQL_0001);
      await fromFiles.exec(SQL_0002);
      await runGameMigrations(pgliteSql(fromRunner));
      // Idempotent: a second run is a no-op.
      await runGameMigrations(pgliteSql(fromRunner));
      const a = await describeSchema(fromFiles);
      const b = await describeSchema(fromRunner);
      expect((a as { columns: unknown[] }).columns.length).toBe(12);
      expect(b).toEqual(a);
    } finally {
      await fromFiles.close();
      await fromRunner.close();
    }
  });
});
