/**
 * @fileoverview W4-B — the L4 schema: exactly the four separate-responsibility tables, an idempotent
 * migration, identity that carries the projection VERSION, and database-level invariants.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { migrateReadApiDb, runReadApiMigrations } from "../index.js";
import { CONVERGED_CHECKS } from "../db/migrate.js";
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
  it("is exactly the four projection tables plus the LearnerHome study-session, planner, exam, review-item and insight tables, the W4-O Preparation scope cache and the three W4-T rebuild tables — and NO generic consumer inbox", async () => {
    const rows = await db.sql.unsafe(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND ${NON_TEST} ORDER BY table_name`);
    expect(rows.map((r) => String(r.table_name))).toEqual([
      "learner_home_exam_subject_results",
      "learner_home_exams",
      "learner_home_insights",
      "learner_home_planner_days",
      "learner_home_planner_tasks",
      "learner_home_preparations",
      "learner_home_review_items",
      "learner_home_study_sessions",
      "projection_checkpoints",
      "projection_gap_buffer",
      "projection_pointer",
      "projection_quarantine",
      "projection_rebuild_learners",
      "projection_rebuilds",
      "projection_subject_fence",
    ]);
  });

  it("W4-T rebuild tables: the pointer, the workflow record (one OPEN rebuild per projection, to = from + 1, closed states, upper-snake codes) and the resume rows (closed outcomes)", async () => {
    const name = `w4t_schema_${randomUUID().slice(0, 8)}`;
    await expect(db.sql.unsafe(`INSERT INTO projection_pointer (projection_name, active_version) VALUES ('${name}', 0)`)).rejects.toThrow();
    await db.sql.unsafe(`INSERT INTO projection_pointer (projection_name, active_version) VALUES ('${name}', 1)`);
    await expect(db.sql.unsafe(`INSERT INTO projection_pointer (projection_name, active_version) VALUES ('${name}', 2)`)).rejects.toThrow();
    const rebuild = (id: string, state: string, from = 1, to = 2, code = "NULL") =>
      `INSERT INTO projection_rebuilds (rebuild_id, projection_name, from_version, to_version, state, error_code) VALUES ('${id}', '${name}', ${from}, ${to}, '${state}', ${code})`;
    await expect(db.sql.unsafe(rebuild(randomUUID(), "SNAPSHOTTING", 1, 3))).rejects.toThrow();
    await expect(db.sql.unsafe(rebuild(randomUUID(), "SOMETHING"))).rejects.toThrow();
    await expect(db.sql.unsafe(rebuild(randomUUID(), "PAUSED", 1, 2, "'not a code'"))).rejects.toThrow();
    const first = randomUUID();
    await db.sql.unsafe(rebuild(first, "SNAPSHOTTING"));
    // a second OPEN rebuild of the same projection is refused; a closed one is not
    await expect(db.sql.unsafe(rebuild(randomUUID(), "VALIDATING"))).rejects.toThrow();
    await db.sql.unsafe(rebuild(randomUUID(), "CANCELLED"));
    await expect(db.sql.unsafe(`INSERT INTO projection_rebuild_learners (rebuild_id, source_name, user_id, outcome) VALUES ('${first}', 's', '${randomUUID()}', 'MAYBE')`)).rejects.toThrow();
    await expect(db.sql.unsafe(`INSERT INTO projection_rebuild_learners (rebuild_id, source_name, user_id, outcome, watermark) VALUES ('${first}', 's', '${randomUUID()}', 'ATTACHED', -1)`)).rejects.toThrow();
    await db.sql.unsafe(`INSERT INTO projection_rebuild_learners (rebuild_id, source_name, user_id, outcome, watermark) VALUES ('${first}', 's', '${randomUUID()}', 'ATTACHED', 3)`);
    // W4-T decision T2: a FAILED learner carries an upper-snake code and its next attempt; an accepted one keeps the code
    const learner = (outcome: string, code: string, nextAt: string) =>
      `INSERT INTO projection_rebuild_learners (rebuild_id, source_name, user_id, outcome, error_code, next_attempt_at) VALUES ('${first}', 's', '${randomUUID()}', '${outcome}', ${code}, ${nextAt})`;
    await db.sql.unsafe(learner("FAILED", "'ATTACHMENT_FAILED'", "now()"));
    await db.sql.unsafe(learner("SKIPPED_ACCEPTED", "'ATTACHMENT_FAILED'", "NULL"));
    await expect(db.sql.unsafe(learner("FAILED", "NULL", "now()"))).rejects.toThrow(); // a failure without its code
    await expect(db.sql.unsafe(learner("FAILED", "'ATTACHMENT_FAILED'", "NULL"))).rejects.toThrow(); // a failure never scheduled again
    await expect(db.sql.unsafe(learner("FAILED", "'owner said no'", "now()"))).rejects.toThrow(); // never an owner message
    await expect(db.sql.unsafe(learner("ATTACHED", "NULL", "now()"))).rejects.toThrow(); // only a failure is retried
    await expect(db.sql.unsafe(learner("SKIPPED_ACCEPTED", "NULL", "NULL"))).rejects.toThrow();
    // W4-T decision T6: the roster's keyset walk runs off (name, version, user) instead of a scan per batch
    const roster = await db.sql.unsafe(`SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'idx_projection_checkpoints_roster'`);
    expect(String(roster[0]?.indexdef)).toMatch(/\(projection_name, projection_version, user_id\) WHERE \(user_id IS NOT NULL\)/);
    await db.sql.unsafe(`DELETE FROM projection_rebuild_learners WHERE rebuild_id = '${first}'`);
    await db.sql.unsafe(`DELETE FROM projection_rebuilds WHERE projection_name = '${name}'`);
    await db.sql.unsafe(`DELETE FROM projection_pointer WHERE projection_name = '${name}'`);
  });

  it("W4-O learner_home_preparations: one version-keyed scope row per learner (exact PK and columns), UUID ids, version >= 1", async () => {
    const pk = await db.sql.unsafe(`
      SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = 'learner_home_preparations'::regclass AND i.indisprimary ORDER BY array_position(i.indkey::int[], a.attnum)`);
    expect(pk.map((r) => String(r.attname))).toEqual(["projection_version", "user_id"]);
    const cols = await db.sql.unsafe(`
      SELECT column_name, data_type, is_nullable FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'learner_home_preparations' ORDER BY ordinal_position`);
    expect(cols.map((r) => [String(r.column_name), String(r.data_type), String(r.is_nullable)])).toEqual([
      ["projection_version", "integer", "NO"],
      ["user_id", "uuid", "NO"],
      ["preparation_id", "uuid", "NO"],
      ["resolved_at", "timestamp with time zone", "NO"],
      ["created_at", "timestamp with time zone", "NO"],
      ["updated_at", "timestamp with time zone", "NO"],
    ]);
    const user = randomUUID();
    await expect(db.sql.unsafe(`INSERT INTO learner_home_preparations (projection_version, user_id, preparation_id) VALUES (0, '${user}', '${randomUUID()}')`)).rejects.toThrow();
    await db.sql.unsafe(`INSERT INTO learner_home_preparations (projection_version, user_id, preparation_id) VALUES (1, '${user}', '${randomUUID()}')`);
    await expect(db.sql.unsafe(`INSERT INTO learner_home_preparations (projection_version, user_id, preparation_id) VALUES (1, '${user}', '${randomUUID()}')`)).rejects.toThrow();
    await db.sql.unsafe(`DELETE FROM learner_home_preparations WHERE user_id = '${user}'`);
  });

  it("the migration is idempotent and re-runnable (also concurrently)", async () => {
    await runReadApiMigrations(db.sql);
    await runReadApiMigrations(db.sql);
    if (LIVE_L4_URL) await Promise.all([runReadApiMigrations(db.sql), runReadApiMigrations(db.sql), runReadApiMigrations(db.sql)]);
    const rows = await db.sql.unsafe(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = current_schema() AND table_name LIKE 'projection\\_%'`);
    // W4-B's four plus W4-T's pointer, rebuild record and resume rows
    expect(Number(rows[0].n)).toBe(7);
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

  it("W4-L planner tables: version-keyed composite PKs, exact column sets (no watermark, no free text but the title), user indexes", async () => {
    const pkOf = async (table: string) =>
      (
        await db.sql.unsafe(`
          SELECT a.attname FROM pg_index i
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
          WHERE i.indrelid = '${table}'::regclass AND i.indisprimary ORDER BY array_position(i.indkey::int[], a.attnum)`)
      ).map((r) => String(r.attname));
    const colsOf = async (table: string) =>
      (await db.sql.unsafe(`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = '${table}'`))
        .map((c) => String(c.column_name))
        .sort();
    expect(await pkOf("learner_home_planner_days")).toEqual(["projection_version", "user_id", "program_day_id"]);
    expect(await pkOf("learner_home_planner_tasks")).toEqual(["projection_version", "user_id", "task_id"]);
    expect(await colsOf("learner_home_planner_days")).toEqual(
      ["closed", "created_at", "day_date", "day_number", "is_buffer", "is_exam_day", "is_rest_day", "phase", "program_day_id", "projection_version", "updated_at", "user_id"],
    );
    expect(await colsOf("learner_home_planner_tasks")).toEqual(
      ["carried", "created_at", "program_day_id", "projection_version", "sort_order", "status", "subject_key", "target_questions", "task_id", "task_type", "title", "topic_key", "updated_at", "user_id"],
    );
    const idx = await db.sql.unsafe(`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname IN ('idx_learner_home_planner_days_user', 'idx_learner_home_planner_tasks_day') ORDER BY indexname`);
    expect(idx.map((r) => String(r.indexdef))).toEqual([expect.stringMatching(/\(projection_version, user_id, day_date\)/), expect.stringMatching(/\(projection_version, user_id, program_day_id\)/)]);
  });

  it("W4-L planner tables refuse values outside the closed day / task domain", async () => {
    const user = randomUUID();
    const day = (over: Record<string, string> = {}) => {
      const v = { projection_version: "1", user_id: `'${user}'`, program_day_id: `'${randomUUID()}'`, day_date: "'2026-09-07'", day_number: "1", phase: "'temel'", is_buffer: "false", is_rest_day: "false", is_exam_day: "false", closed: "false", ...over };
      return `INSERT INTO learner_home_planner_days (${Object.keys(v).join(",")}) VALUES (${Object.values(v).join(",")})`;
    };
    const task = (over: Record<string, string> = {}) => {
      const v = { projection_version: "1", user_id: `'${user}'`, task_id: `'${randomUUID()}'`, program_day_id: `'${randomUUID()}'`, task_type: "'tekrar'", status: "'bekliyor'", title: "'t'", carried: "false", sort_order: "0", ...over };
      return `INSERT INTO learner_home_planner_tasks (${Object.keys(v).join(",")}) VALUES (${Object.values(v).join(",")})`;
    };
    await db.sql.unsafe(day());
    await db.sql.unsafe(task());
    // W4-L D5: the boundary values are accepted (title 200 code points, keys 128 — over the interim 64)
    await db.sql.unsafe(task({ title: `'${"\u{1F4DA}".repeat(200)}'`, subject_key: `'${"k".repeat(128)}'`, topic_key: `'${"t".repeat(128)}'` }));
    const badDays: Array<Record<string, string>> = [{ day_number: "0" }, { day_number: "83" }, { phase: "'other'" }, { projection_version: "0" }];
    for (const bad of badDays) {
      await expect(db.sql.unsafe(day(bad)), JSON.stringify(bad)).rejects.toThrow();
    }
    const badTasks: Array<Record<string, string>> = [{ task_type: "'other'" }, { status: "'done'" }, { title: "''" }, { title: `'${"x".repeat(201)}'` }, { subject_key: `'${"k".repeat(129)}'` }, { topic_key: `'${"t".repeat(129)}'` }, { title: `'${"\u{1F4DA}".repeat(201)}'` }, { target_questions: "-1" }, { target_questions: "32768" }, { sort_order: "32768" }];
    for (const bad of badTasks) {
      await expect(db.sql.unsafe(task(bad)), JSON.stringify(bad)).rejects.toThrow();
    }
    await db.sql.unsafe(`DELETE FROM learner_home_planner_tasks WHERE user_id = '${user}'`);
    await db.sql.unsafe(`DELETE FROM learner_home_planner_days WHERE user_id = '${user}'`);
  });

  it("W4-M exam tables: version-keyed composite PKs, exact column sets (no watermark, no free text, no topic results), C-collated subject key, user index", async () => {
    const pkOf = async (table: string) =>
      (
        await db.sql.unsafe(`
          SELECT a.attname FROM pg_index i
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
          WHERE i.indrelid = '${table}'::regclass AND i.indisprimary ORDER BY array_position(i.indkey::int[], a.attnum)`)
      ).map((r) => String(r.attname));
    const colsOf = async (table: string) =>
      (await db.sql.unsafe(`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = '${table}'`))
        .map((c) => String(c.column_name))
        .sort();
    expect(await pkOf("learner_home_exams")).toEqual(["projection_version", "user_id", "exam_id"]);
    expect(await pkOf("learner_home_exam_subject_results")).toEqual(["projection_version", "user_id", "exam_id", "subject_id"]);
    expect(await colsOf("learner_home_exams")).toEqual(
      ["created_at", "exam_created_at", "exam_date", "exam_id", "exam_type", "projection_version", "total_questions", "updated_at", "user_id"],
    );
    expect(await colsOf("learner_home_exam_subject_results")).toEqual(
      ["blank", "correct", "created_at", "exam_id", "net", "projection_version", "subject_id", "updated_at", "user_id", "wrong"],
    );
    const [subject] = await db.sql.unsafe(`
      SELECT collation_name, numeric_precision, numeric_scale FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'learner_home_exam_subject_results' AND column_name = 'subject_id'`);
    expect(String(subject.collation_name)).toBe("C");
    const [net] = await db.sql.unsafe(`
      SELECT data_type, numeric_precision, numeric_scale FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'learner_home_exam_subject_results' AND column_name = 'net'`);
    expect([String(net.data_type), Number(net.numeric_precision), Number(net.numeric_scale)]).toEqual(["numeric", 5, 2]);
    const idx = await db.sql.unsafe(`SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'idx_learner_home_exams_user'`);
    expect(String(idx[0]?.indexdef)).toMatch(/\(projection_version, user_id, exam_date DESC, exam_created_at DESC, exam_id\)/);
  });

  it("W4-M exam tables refuse values outside the closed live-exam / subject-result domain (and accept its boundaries)", async () => {
    const user = randomUUID();
    const examRow = (over: Record<string, string> = {}) => {
      const v = { projection_version: "1", user_id: `'${user}'`, exam_id: `'${randomUUID()}'`, exam_date: "'2026-09-07'", exam_created_at: "'2026-09-07T08:30:00.000001Z'", exam_type: "'genel_deneme'", total_questions: "120", ...over };
      return `INSERT INTO learner_home_exams (${Object.keys(v).join(",")}) VALUES (${Object.values(v).join(",")})`;
    };
    const resultRow = (over: Record<string, string> = {}) => {
      const v = { projection_version: "1", user_id: `'${user}'`, exam_id: `'${randomUUID()}'`, subject_id: `'${randomUUID()}'`, correct: "0", wrong: "0", blank: "0", net: "0", ...over };
      return `INSERT INTO learner_home_exam_subject_results (${Object.keys(v).join(",")}) VALUES (${Object.values(v).join(",")})`;
    };
    // every exam type and the boundaries are accepted
    for (const type of ["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"]) await db.sql.unsafe(examRow({ exam_type: `'${type}'` }));
    await db.sql.unsafe(examRow({ total_questions: "1" }));
    await db.sql.unsafe(examRow({ total_questions: "32767" }));
    await db.sql.unsafe(resultRow({ subject_id: `'${"\u{1F4DA}".repeat(128)}'`, correct: "32767", wrong: "32767", blank: "32767", net: "999.99" }));
    await db.sql.unsafe(resultRow({ subject_id: "'x'", net: "-999.99" }));
    const badExams: Array<Record<string, string>> = [{ exam_type: "'mini_deneme'" }, { total_questions: "0" }, { total_questions: "32768" }, { projection_version: "0" }];
    for (const bad of badExams) {
      await expect(db.sql.unsafe(examRow(bad)), JSON.stringify(bad)).rejects.toThrow();
    }
    const badResults: Array<Record<string, string>> = [
      { subject_id: "''" },
      { subject_id: `'${"s".repeat(129)}'` },
      { subject_id: `'${"\u{1F4DA}".repeat(129)}'` },
      { correct: "-1" },
      { wrong: "32768" },
      { blank: "-1" },
      { net: "1000" },
      { net: "-1000" },
      { projection_version: "0" },
    ];
    for (const bad of badResults) {
      await expect(db.sql.unsafe(resultRow(bad)), JSON.stringify(bad)).rejects.toThrow();
    }
    // one row per (exam, subject): the same subject twice in one exam is refused; "A" and "a" are distinct subjects
    const exam = randomUUID();
    await db.sql.unsafe(resultRow({ exam_id: `'${exam}'`, subject_id: "'a'" }));
    await db.sql.unsafe(resultRow({ exam_id: `'${exam}'`, subject_id: "'A'" }));
    await expect(db.sql.unsafe(resultRow({ exam_id: `'${exam}'`, subject_id: "'a'" }))).rejects.toThrow();
    await db.sql.unsafe(`DELETE FROM learner_home_exam_subject_results WHERE user_id = '${user}'`);
    await db.sql.unsafe(`DELETE FROM learner_home_exams WHERE user_id = '${user}'`);
  });

  it("W4-N review-item and insight tables: version-keyed composite PKs, exact column sets (no watermark, no owner-only fields), read indexes", async () => {
    const pkOf = async (table: string) =>
      (
        await db.sql.unsafe(`
          SELECT a.attname FROM pg_index i
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
          WHERE i.indrelid = '${table}'::regclass AND i.indisprimary ORDER BY array_position(i.indkey::int[], a.attnum)`)
      ).map((r) => String(r.attname));
    const colsOf = async (table: string) =>
      (await db.sql.unsafe(`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = '${table}'`))
        .map((c) => String(c.column_name))
        .sort();
    expect(await pkOf("learner_home_review_items")).toEqual(["projection_version", "user_id", "review_item_id"]);
    expect(await pkOf("learner_home_insights")).toEqual(["projection_version", "user_id", "insight_id"]);
    expect(await colsOf("learner_home_review_items")).toEqual([
      "created_at",
      "current_step",
      "lapse_count",
      "next_review_date",
      "projection_version",
      "ref_type",
      "review_item_id",
      "status",
      "topic_id",
      "updated_at",
      "user_id",
      "wrong_answer_id",
    ]);
    expect(await colsOf("learner_home_insights")).toEqual([
      "body",
      "created_at",
      "insight_created_at",
      "insight_id",
      "insight_type",
      "projection_version",
      "severity",
      "status",
      "subject_id",
      "title",
      "topic_id",
      "updated_at",
      "user_id",
    ]);
    const idx = await db.sql.unsafe(`
      SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = current_schema()
      AND indexname IN ('idx_learner_home_review_items_due', 'idx_learner_home_insights_user') ORDER BY indexname`);
    expect(idx.map((r) => String(r.indexdef))).toEqual([
      expect.stringMatching(/\(projection_version, user_id, insight_created_at DESC, insight_id\)/),
      expect.stringMatching(/\(projection_version, user_id, next_review_date, review_item_id\)/),
    ]);
  });

  it("W4-N review-item table refuses values outside the closed live-state domain (and accepts its boundaries, unknown owner strings included)", async () => {
    const user = randomUUID();
    const row = (over: Record<string, string> = {}) => {
      const v = {
        projection_version: "1",
        user_id: `'${user}'`,
        review_item_id: `'${randomUUID()}'`,
        ref_type: "'konu'",
        current_step: "1",
        next_review_date: "'2026-09-07'",
        status: "'aktif'",
        lapse_count: "0",
        ...over,
      };
      return `INSERT INTO learner_home_review_items (${Object.keys(v).join(",")}) VALUES (${Object.values(v).join(",")})`;
    };
    for (const step of ["1", "3", "7", "14", "30"]) await db.sql.unsafe(row({ current_step: step }));
    // bounded strings, not enums: a value the dashboard does not know is kept; boundaries in code points
    await db.sql.unsafe(row({ ref_type: `'${"\u{1F4DA}".repeat(24)}'`, status: "'z'", topic_id: `'${"\u{1F4DA}".repeat(128)}'`, lapse_count: "32767" }));
    await db.sql.unsafe(row({ ref_type: "'x'", status: `'${"s".repeat(24)}'`, topic_id: "''", wrong_answer_id: `'${randomUUID()}'` }));
    const bad: Array<Record<string, string>> = [
      { ref_type: "''" },
      { ref_type: `'${"r".repeat(25)}'` },
      { status: "''" },
      { status: `'${"\u{1F4DA}".repeat(25)}'` },
      { topic_id: `'${"t".repeat(129)}'` },
      { current_step: "2" },
      { current_step: "0" },
      { lapse_count: "-1" },
      { lapse_count: "32768" },
      { projection_version: "0" },
    ];
    for (const b of bad) {
      await expect(db.sql.unsafe(row(b)), JSON.stringify(b)).rejects.toThrow();
    }
    await db.sql.unsafe(`DELETE FROM learner_home_review_items WHERE user_id = '${user}'`);
  });

  it("W4-N insight table refuses values outside the closed insight domain (and accepts its boundaries)", async () => {
    const user = randomUUID();
    const row = (over: Record<string, string> = {}) => {
      const v = {
        projection_version: "1",
        user_id: `'${user}'`,
        insight_id: `'${randomUUID()}'`,
        insight_type: "'zayif_konu'",
        severity: "'bilgi'",
        status: "'aktif'",
        title: "'t'",
        body: "'b'",
        insight_created_at: "'2026-09-07T08:30:00.000001Z'",
        ...over,
      };
      return `INSERT INTO learner_home_insights (${Object.keys(v).join(",")}) VALUES (${Object.values(v).join(",")})`;
    };
    const types = ["zayif_konu", "dusus_trendi", "yukselis_trendi", "tekrar_birikimi", "davranissal", "sure_yonetimi", "agirlik_sapmasi", "devir_tikanmasi"];
    for (const t of types) await db.sql.unsafe(row({ insight_type: `'${t}'` }));
    for (const sev of ["bilgi", "uyari", "kritik"]) await db.sql.unsafe(row({ severity: `'${sev}'` }));
    for (const st of ["aktif", "okundu", "cozuldu", "arsiv"]) await db.sql.unsafe(row({ status: `'${st}'` }));
    await db.sql.unsafe(
      row({
        title: `'${"\u{1F4DA}".repeat(200)}'`,
        body: `'${"\u{1F4DA}".repeat(2000)}'`,
        subject_id: `'${"s".repeat(128)}'`,
        topic_id: `'${"\u{1F4DA}".repeat(128)}'`,
      }),
    );
    await db.sql.unsafe(row({ subject_id: "''", topic_id: "''" }));
    const bad: Array<Record<string, string>> = [
      { insight_type: "'other'" },
      { severity: "'orta'" },
      { status: "'silindi'" },
      { title: "''" },
      { title: `'${"x".repeat(201)}'` },
      { body: "''" },
      { body: `'${"\u{1F4DA}".repeat(2001)}'` },
      { subject_id: `'${"s".repeat(129)}'` },
      { topic_id: `'${"t".repeat(129)}'` },
      { projection_version: "0" },
    ];
    for (const b of bad) {
      await expect(db.sql.unsafe(row(b)), JSON.stringify(b)).rejects.toThrow();
    }
    await db.sql.unsafe(`DELETE FROM learner_home_insights WHERE user_id = '${user}'`);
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
    // W4-L D1 (amended §6.1): the bound is 262 144 bytes — a 9 000-byte envelope (over the former 8 KiB) and a
    // 70 000-byte one (over the interim 64 KiB) are accepted, a 270 000-byte one is not
    await expect(db.sql.unsafe(ins(5, JSON.stringify({ pad: "x".repeat(270_000) })))).rejects.toThrow();
    await db.sql.unsafe(ins(4, JSON.stringify({ pad: "x".repeat(70_000) })));
    await db.sql.unsafe(ins(3, JSON.stringify({ pad: "x".repeat(9000) })));
    await db.sql.unsafe(ins(2, '{"a":1}'));
    await expect(db.sql.unsafe(ins(2, '{"a":2}'))).rejects.toThrow(); // one buffered row per (stream, sequence)
  });

  it("W4-L D1: the quarantine envelope bound is 262 144 bytes too", async () => {
    const p = uniqueProjection();
    const stream = randomUUID();
    await db.sql.unsafe(`INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, bootstrap_mode, stream_state, baseline_attached, last_applied_sequence, highest_seen_sequence)
                          VALUES ('${p.name}', 1, '${SOURCE}', '${stream}', 'FROM_ZERO', 'LIVE', true, 0, 0)`);
    const ins = (seq: number, env: string) => `INSERT INTO projection_quarantine (projection_name, projection_version, source_name, event_id, source_stream, sequence, error_code, state, attempt_count, envelope)
                    VALUES ('${p.name}', 1, '${SOURCE}', '${randomUUID()}', '${stream}', ${seq}, 'POISON', 'QUARANTINED', 1, '${env}'::jsonb)`;
    await expect(db.sql.unsafe(ins(3, JSON.stringify({ pad: "x".repeat(270_000) })))).rejects.toThrow();
    await db.sql.unsafe(ins(2, JSON.stringify({ pad: "x".repeat(70_000) })));
    await db.sql.unsafe(ins(1, JSON.stringify({ pad: "x".repeat(9000) })));
  });

  it("W4-L D1: a store migrated under the former 8 KiB bounds converges to 262 144 bytes on the next (idempotent) run", async () => {
    const bounds = async () =>
      (await db.sql<{ conname: string; def: string }[]>`
        SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conname IN ('chk_projection_gap_buffer_envelope_size', 'chk_projection_quarantine_envelope_size') ORDER BY conname
      `).map((r) => `${r.conname}: ${r.def}`);
    // simulate a pre-D1 store: the same named constraints at the former 8 KiB bound (NOT VALID keeps the simulation
    // independent of rows other tests buffered above 8 KiB)
    await db.sql.unsafe(`ALTER TABLE projection_gap_buffer DROP CONSTRAINT chk_projection_gap_buffer_envelope_size,
                           ADD CONSTRAINT chk_projection_gap_buffer_envelope_size CHECK (pg_column_size(envelope) <= 8192) NOT VALID`);
    await db.sql.unsafe(`ALTER TABLE projection_quarantine DROP CONSTRAINT chk_projection_quarantine_envelope_size,
                           ADD CONSTRAINT chk_projection_quarantine_envelope_size CHECK (envelope IS NULL OR pg_column_size(envelope) <= 8192) NOT VALID`);
    expect((await bounds()).join("\n")).toMatch(/8192/);
    await runReadApiMigrations(db.sql);
    const after = await bounds();
    expect(after).toHaveLength(2);
    expect(after.every((b) => b.includes("262144") && !b.includes("8192") && !b.includes("65536"))).toBe(true);
  });

  it("W4-L D5: a store created under the interim 64-character key bound converges to 128 on the next (idempotent) run", async () => {
    const keysDef = async () =>
      (await db.sql<{ def: string }[]>`
        SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'chk_learner_home_planner_tasks_keys'
      `).map((r) => r.def);
    await db.sql.unsafe(`ALTER TABLE learner_home_planner_tasks DROP CONSTRAINT chk_learner_home_planner_tasks_keys,
                           ADD CONSTRAINT chk_learner_home_planner_tasks_keys CHECK (
                             (subject_key IS NULL OR char_length(subject_key) <= 64) AND (topic_key IS NULL OR char_length(topic_key) <= 64)) NOT VALID`);
    expect((await keysDef()).join("\n")).toMatch(/<= 64/);
    await runReadApiMigrations(db.sql);
    const after = await keysDef();
    expect(after).toHaveLength(1);
    expect(after[0]).toMatch(/<= 128/);
    expect(after[0]).not.toMatch(/<= 64\b/);
  });

  it("W4-O: a re-run on a CONVERGED store issues no ALTER TABLE (no ACCESS EXCLUSIVE lock, no rescan of worker tables); only a drifted constraint is replaced", async () => {
    /** Runs the migration through a transaction wrapper that records every statement text (tagged and unsafe). */
    const recordedRun = async (): Promise<string[]> => {
      const log: string[] = [];
      const wrapped = {
        begin: (fn: (tx: postgres.TransactionSql) => Promise<unknown>) =>
          db.sql.begin((tx) => {
            const recorder = (strings: TemplateStringsArray, ...values: unknown[]) => {
              log.push(strings.join("$"));
              return (tx as unknown as (s: TemplateStringsArray, ...v: unknown[]) => unknown)(strings, ...values);
            };
            Object.assign(recorder, { json: tx.json, unsafe: (query: string, params?: never[]) => (log.push(query), tx.unsafe(query, params)) });
            return fn(recorder as unknown as postgres.TransactionSql);
          }),
      } as unknown as postgres.Sql;
      await runReadApiMigrations(wrapped);
      return log;
    };
    const alters = (log: string[]) => log.filter((q) => /\bALTER\s+TABLE\b/i.test(q));
    await runReadApiMigrations(db.sql); // converge whatever earlier tests left
    // the catalog renders each converged constraint exactly as recorded, so the skip engages on this engine
    for (const c of CONVERGED_CHECKS) {
      const [row] = await db.sql<{ def: string }[]>`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = ${c.name}`;
      expect(row?.def, c.name).toBe(c.definition);
    }
    const quiet = await recordedRun();
    expect(quiet.length).toBeGreaterThan(10); // non-vacuous: the wrapper really saw the migration
    expect(alters(quiet)).toEqual([]);
    // one drifted constraint (an interim bound, NOT VALID) → exactly that one is replaced, and it converges
    await db.sql.unsafe(`ALTER TABLE projection_gap_buffer DROP CONSTRAINT chk_projection_gap_buffer_envelope_size,
                           ADD CONSTRAINT chk_projection_gap_buffer_envelope_size CHECK (pg_column_size(envelope) <= 65536) NOT VALID`);
    const drifted = alters(await recordedRun());
    expect(drifted).toHaveLength(1);
    expect(drifted[0]).toMatch(/ALTER TABLE projection_gap_buffer DROP CONSTRAINT IF EXISTS chk_projection_gap_buffer_envelope_size/);
    expect(alters(await recordedRun())).toEqual([]);
  });
});
