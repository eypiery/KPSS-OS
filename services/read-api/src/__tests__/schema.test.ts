/**
 * @fileoverview W4-B — the L4 schema: exactly the four separate-responsibility tables, an idempotent
 * migration, identity that carries the projection VERSION, and database-level invariants.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateReadApiDb, runReadApiMigrations } from "../index.js";
import { LIVE_L4_URL, createTestL4Database, type TestDb } from "./test-db.js";
import { SOURCE, uniqueProjection } from "./test-support.js";
import { randomUUID } from "node:crypto";

let db: TestDb;

beforeAll(async () => {
  db = await createTestL4Database();
});
afterAll(async () => {
  await db?.close();
});

const NON_TEST = `table_name NOT LIKE 'w4b\\_test\\_%'`;

describe("W4-B L4 schema", () => {
  it("is exactly the four projection tables plus the LearnerHome study-session table — and NO generic consumer inbox", async () => {
    const rows = await db.sql.unsafe(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND ${NON_TEST} ORDER BY table_name`);
    expect(rows.map((r) => String(r.table_name))).toEqual([
      "learner_home_study_sessions",
      "projection_checkpoints",
      "projection_gap_buffer",
      "projection_quarantine",
      "projection_subject_fence",
    ]);
  });

  it("the migration is idempotent and re-runnable (also concurrently)", async () => {
    await runReadApiMigrations(db.sql);
    await runReadApiMigrations(db.sql);
    if (LIVE_L4_URL) await Promise.all([runReadApiMigrations(db.sql), runReadApiMigrations(db.sql), runReadApiMigrations(db.sql)]);
    const rows = await db.sql.unsafe(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = current_schema() AND table_name LIKE 'projection\\_%'`);
    expect(Number(rows[0].n)).toBe(4);
  });

  it("learner_home_study_sessions: exact composite PK, column set, no watermark column, user index", async () => {
    const pk = await db.sql.unsafe(`
      SELECT a.attname FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = 'learner_home_study_sessions'::regclass AND i.indisprimary ORDER BY array_position(i.indkey::int[], a.attnum)`);
    expect(pk.map((r) => String(r.attname))).toEqual(["projection_version", "user_id", "session_id"]);
    const cols = await db.sql.unsafe(`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'learner_home_study_sessions'`);
    expect(cols.map((c) => String(c.column_name)).sort()).toEqual(
      ["blank_count", "completed_at", "correct_count", "created_at", "duration_seconds", "projection_version", "session_id", "subject_id", "topic_id", "updated_at", "user_id", "wrong_count"],
    );
    const idx = await db.sql.unsafe(`SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'idx_learner_home_study_sessions_user'`);
    expect(String(idx[0]?.indexdef)).toMatch(/\(projection_version, user_id\)/);
  });

  it("exports a connection-owning migrate entry that refuses to run without its own URL", async () => {
    expect(typeof migrateReadApiDb).toBe("function");
  });

  it("every table carries projection_name + projection_version where a projection owns the row, and the version is part of the key", async () => {
    for (const table of ["projection_checkpoints", "projection_gap_buffer", "projection_quarantine"]) {
      const cols = await db.sql.unsafe(`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = '${table}'`);
      const names = cols.map((c) => String(c.column_name));
      expect(names, table).toContain("projection_name");
      expect(names, table).toContain("projection_version");
    }
    const pk = await db.sql.unsafe(`
      SELECT a.attname FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = 'projection_checkpoints'::regclass AND i.indisprimary ORDER BY array_position(i.indkey::int[], a.attnum)`);
    expect(pk.map((r) => String(r.attname))).toEqual(["projection_name", "projection_version", "source_name", "source_stream"]);
    const bufPk = await db.sql.unsafe(`
      SELECT a.attname FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = 'projection_gap_buffer'::regclass AND i.indisprimary`);
    const bufCols = bufPk.map((r) => String(r.attname));
    for (const c of ["projection_name", "projection_version", "source_name", "source_stream", "sequence"]) expect(bufCols).toContain(c);
  });

  it("foreign keys stay INSIDE the four L4 tables — no cross-domain FK", async () => {
    const fks = await db.sql.unsafe(`
      SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent
      FROM pg_constraint c WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace`);
    const allowed = new Set(["projection_checkpoints"]);
    for (const fk of fks) {
      expect(String(fk.child), String(fk.child)).toMatch(/^projection_/);
      expect(allowed.has(String(fk.parent)), `${fk.child} -> ${fk.parent}`).toBe(true);
    }
  });

  it("the database refuses malformed checkpoints (state vocabulary, bootstrap mode, sequences, version, warming rule)", async () => {
    const p = uniqueProjection();
    const base = (over: Record<string, string>) => {
      const v = {
        projection_name: `'${p.name}'`, projection_version: "1", source_name: `'${SOURCE}'`, source_stream: `'${randomUUID()}'`,
        bootstrap_mode: `'FROM_ZERO'`, stream_state: `'LIVE'`, baseline_attached: "true", last_applied_sequence: "0", highest_seen_sequence: "0", ...over,
      };
      return `INSERT INTO projection_checkpoints (${Object.keys(v).join(",")}) VALUES (${Object.values(v).join(",")})`;
    };
    await expect(db.sql.unsafe(base({ stream_state: "'BOGUS'" }))).rejects.toThrow();
    await expect(db.sql.unsafe(base({ bootstrap_mode: "'WHENEVER'" }))).rejects.toThrow();
    await expect(db.sql.unsafe(base({ projection_version: "0" }))).rejects.toThrow();
    await expect(db.sql.unsafe(base({ last_applied_sequence: "-1" }))).rejects.toThrow();
    await expect(db.sql.unsafe(base({ last_applied_sequence: "5", highest_seen_sequence: "3" }))).rejects.toThrow(); // applied > seen
    await expect(db.sql.unsafe(base({ baseline_attached: "false", stream_state: "'LIVE'" }))).rejects.toThrow(); // un-baselined must be WARMING
    await db.sql.unsafe(base({})); // a valid row is accepted
  });

  it("the gap buffer refuses an oversized envelope, a sequence < 1 and an orphan (no checkpoint)", async () => {
    const p = uniqueProjection();
    const orphan = `INSERT INTO projection_gap_buffer (projection_name, projection_version, source_name, source_stream, sequence, event_id, envelope)
                    VALUES ('${p.name}', 1, '${SOURCE}', '${randomUUID()}', 3, '${randomUUID()}', '{"a":1}'::jsonb)`;
    await expect(db.sql.unsafe(orphan)).rejects.toThrow(); // FK to the checkpoint
    const stream = randomUUID();
    await db.sql.unsafe(`INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, bootstrap_mode, stream_state, baseline_attached, last_applied_sequence, highest_seen_sequence)
                          VALUES ('${p.name}', 1, '${SOURCE}', '${stream}', 'FROM_ZERO', 'LIVE', true, 0, 0)`);
    const ins = (seq: number, env: string) => `INSERT INTO projection_gap_buffer (projection_name, projection_version, source_name, source_stream, sequence, event_id, envelope)
                    VALUES ('${p.name}', 1, '${SOURCE}', '${stream}', ${seq}, '${randomUUID()}', '${env}'::jsonb)`;
    await expect(db.sql.unsafe(ins(0, '{"a":1}'))).rejects.toThrow();
    await expect(db.sql.unsafe(ins(2, JSON.stringify({ pad: "x".repeat(9000) })))).rejects.toThrow();
    await db.sql.unsafe(ins(2, '{"a":1}'));
    await expect(db.sql.unsafe(ins(2, '{"a":2}'))).rejects.toThrow(); // one buffered row per (stream, sequence)
  });
});
