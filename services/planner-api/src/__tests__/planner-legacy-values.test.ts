/**
 * W8-B — the ONE T22 projection of `program_days` / `tasks` (`domain/planner-legacy-values.ts`; WAVE8_EXECUTION_BRIEF
 * T2, T6, T19, T22) and its losslessness on a real database.
 *
 *  1. `rowSha256` = the W8-C `planner.row-digest` v1 golden for every vector (canonical JSON byte for byte), equal to the
 *     contract reference; the topic-key T2 / T19 form equals the golden's `topicKeyForms`;
 *  2. values outside a column's domain fail closed (`PlannerLegacyValueError`), nothing clamped or dropped;
 *  3. the W8-C baseline golden round-trips: its raw legacy rows, written into a database whose legacy CHECKs were
 *     dropped (a pre-CHECK table / an import), come back from the baseline source EXACTLY as `validResponses[0]`
 *     (raw text, digests, T22 tokens, `rowSha256`), Ajv-valid against the resolved schema and passing both page rules;
 *  4. legacy values no legacy WRITER can reach through a fact (W8-P's "unreachable" group: `day_number = 83`, an
 *     out-of-set `phase`, `date = 'infinity'`), plus BC / five-digit-year / ±infinity timestamps, 64 KiB notes, a
 *     300-code-point topic key and unknown codes, are returned losslessly — this file is where their losslessness is
 *     proven (T22), and the fact row state W8-P builds from the same projected row carries the same `rowSha256`.
 *
 * Database: its OWN disposable one — a scratch database on the PG17 lane when `W8_LIVE_PG_REQUIRED=1`
 * (`support/w8-live-pg-lane.ts`), otherwise the embedded engine (the shared `TEST_PLANNER_DATABASE_URL` is never used,
 * because this file drops legacy CHECK constraints). Synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  computePlannerProgramDayRowSha256,
  computePlannerTaskRowSha256,
  hasPlannerBaselinePageOrder,
  hasPlannerBaselineRowIntegrity,
  isGetPlannerBaselineResponse,
  plannerCanonicalJson,
  type GetPlannerBaselineResponse,
  type PlannerBaselineProgramDay,
  type PlannerBaselineTask,
  type PlannerProgramDayRowState,
  type PlannerTaskRowState,
} from "@kpss/contracts";
import { canonicalJsonStringify } from "../events/canonical-json.js";
import {
  PLANNER_LEGACY_UNREPRESENTABLE,
  PlannerLegacyValueError,
  plannerLegacyDateSql,
  plannerLegacyTimestampSql,
  plannerProgramDaySelectSql,
  plannerRowSha256,
  plannerTaskSelectSql,
  plannerTextDigest,
  plannerTopicKeyColumns,
  programDayRowState,
  programDayRowStateFromRow,
  taskRowState,
  taskRowStateFromRow,
  toPlannerBaselineProgramDay,
  toPlannerBaselineTask,
} from "../domain/planner-legacy-values.js";
import { createPlannerBaselineSource } from "../adapters/planner-baseline-source.js";
import { createTestPlannerDatabase } from "./test-pg-helper.js";
import { createPlannerScratchDatabase, W8_LIVE_PG_REQUIRED } from "./support/w8-live-pg-lane.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const CONFORMANCE = path.join(REPO_ROOT, "contracts/conformance");
const BASELINE_MODULE = "queries/planner.get-planner-baseline.v1.json";

interface DigestVector {
  name: string;
  kind: "programDay" | "task";
  rowState: Record<string, unknown>;
  canonicalJson: string;
  rowSha256: string;
}
interface DigestGolden {
  vectors: DigestVector[];
  topicKeyForms: Array<{ name: string; raw: string | null; topicKey: string | null; topicKeyOversize: { sha256: string; length: number } | null }>;
}
interface BaselineGolden {
  validResponses: Array<{ name: string; limit: number; response: GetPlannerBaselineResponse }>;
}

let digestGolden: DigestGolden;
let baselineGolden: BaselineGolden;
let validateResponse: ((v: unknown) => boolean) & { errors?: unknown };

beforeAll(async () => {
  digestGolden = JSON.parse(await readFile(path.join(CONFORMANCE, "planner.row-digest.v1.golden.json"), "utf8")) as DigestGolden;
  baselineGolden = JSON.parse(await readFile(path.join(CONFORMANCE, "planner.get-planner-baseline.v1.golden.json"), "utf8")) as BaselineGolden;
  const { resolveGraph } = await import("../../../../contracts/codegen/resolve.mjs");
  const { def } = await resolveGraph();
  validateResponse = def(BASELINE_MODULE, "GetPlannerBaselineResponse") as typeof validateResponse;
});

/** The page of a golden response with every learner's rows sorted by id (row order is not part of the contract). */
function byId(page: GetPlannerBaselineResponse): GetPlannerBaselineResponse {
  return {
    nextAfterUserId: page.nextAfterUserId,
    learners: page.learners.map((l) => ({
      ...l,
      days: [...l.days].sort((a, b) => a.programDayId.localeCompare(b.programDayId)),
      tasks: [...l.tasks].sort((a, b) => a.taskId.localeCompare(b.taskId)),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// 1. The shared row digest
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-B legacy values — rowSha256 equals the W8-C planner.row-digest v1 golden", () => {
  it("every vector: the canonical JSON is byte-identical and the digest equals the golden and the contract reference", () => {
    expect(digestGolden.vectors.length).toBeGreaterThanOrEqual(10);
    expect(new Set(digestGolden.vectors.map((v) => v.kind))).toEqual(new Set(["programDay", "task"]));
    for (const v of digestGolden.vectors) {
      expect(canonicalJsonStringify(v.rowState), v.name).toBe(v.canonicalJson);
      expect(plannerRowSha256(v.rowState as unknown as PlannerTaskRowState), v.name).toBe(v.rowSha256);
      const reference =
        v.kind === "programDay"
          ? computePlannerProgramDayRowSha256(v.rowState as unknown as PlannerProgramDayRowState)
          : computePlannerTaskRowSha256(v.rowState as unknown as PlannerTaskRowState);
      expect(reference, v.name).toBe(v.rowSha256);
      expect(plannerCanonicalJson(v.rowState), v.name).toBe(v.canonicalJson);
    }
  });

  it("bite: one changed byte of a row state changes the digest", () => {
    const v = digestGolden.vectors[0]!;
    expect(plannerRowSha256({ ...v.rowState, dayNumber: 7 } as unknown as PlannerProgramDayRowState)).not.toBe(v.rowSha256);
  });

  it("the topic-key form (inline <= 128 code points, else NULL + digest) equals the golden's topicKeyForms", () => {
    expect(digestGolden.topicKeyForms.length).toBeGreaterThanOrEqual(5);
    for (const f of digestGolden.topicKeyForms) {
      expect(plannerTopicKeyColumns(f.raw), f.name).toEqual({ topicKey: f.topicKey, topicKeyOversize: f.topicKeyOversize });
    }
  });

  it("the T19 text digest is SHA-256 + UTF-8 byte count", () => {
    expect(plannerTextDigest("")).toEqual({ sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", length: 0 });
    expect(plannerTextDigest("ç😀").length).toBe(6);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// 2. Fail closed outside a column's domain
// ---------------------------------------------------------------------------------------------------------------------

const DAY_ROW = {
  id: "00000000-0000-4000-8000-0000008bd001",
  user_id: "00000000-0000-4000-8000-0000008b0001",
  day_date: "2026-07-20",
  day_number: 6,
  phase: "temel",
  is_buffer: false,
  is_exam_day: false,
  is_rest_day: false,
  note: null,
  edit_note: null,
  edited_at: null,
  closed_at: null,
  created_at: "2026-07-15T06:00:00.000001Z",
  updated_at: "2026-07-15T06:00:00.000001Z",
};
const TASK_ROW = {
  id: "00000000-0000-4000-8000-0000008be001",
  user_id: DAY_ROW.user_id,
  program_day_id: DAY_ROW.id,
  subject_key: "matematik",
  topic_key: "temel-kavramlar",
  type: "konu_calisma",
  title: "Temel kavramlar",
  target_questions: null,
  status: "bekliyor",
  carried_from_task_id: null,
  carry_count: 0,
  sort_order: 1,
  completed_at: null,
  cancel_note: null,
  created_at: "2026-07-15T06:00:00.000002Z",
  updated_at: "2026-07-15T06:00:00.000002Z",
};

describe("W8-B legacy values — values outside a column's domain fail closed", () => {
  it("well-formed rows project, and the fact row state is the baseline row state (same digest)", () => {
    const day = toPlannerBaselineProgramDay(DAY_ROW);
    expect(day.rowSha256).toBe(computePlannerProgramDayRowSha256(programDayRowState(DAY_ROW.user_id, day)));
    expect(programDayRowStateFromRow(DAY_ROW)).toEqual(programDayRowState(DAY_ROW.user_id, day));
    const task = toPlannerBaselineTask(TASK_ROW);
    expect(task.rowSha256).toBe(computePlannerTaskRowSha256(taskRowState(TASK_ROW.user_id, task)));
    expect(taskRowStateFromRow(TASK_ROW)).toEqual(taskRowState(TASK_ROW.user_id, task));
  });

  it.each([
    ["a 33-code-point phase", { ...DAY_ROW, phase: "x".repeat(33) }],
    ["a day number above SMALLINT", { ...DAY_ROW, day_number: 32768 }],
    ["a fractional day number", { ...DAY_ROW, day_number: 1.5 }],
    ["an unprojected date", { ...DAY_ROW, day_date: "2026-7-20" }],
    ["a millisecond timestamp", { ...DAY_ROW, created_at: "2026-07-15T06:00:00.000Z" }],
    ["a NULL created_at", { ...DAY_ROW, created_at: null }],
    ["a non-boolean flag", { ...DAY_ROW, is_buffer: "f" }],
    ["an upper-case uuid", { ...DAY_ROW, id: DAY_ROW.id.toUpperCase() }],
  ])("program_days: %s", (_label, row) => {
    expect(() => toPlannerBaselineProgramDay(row)).toThrow(PlannerLegacyValueError);
  });

  it.each([
    ["a 129-code-point subject key (not carriable by the contract)", { ...TASK_ROW, subject_key: "ç".repeat(129) }],
    ["a 33-code-point status", { ...TASK_ROW, status: "y".repeat(33) }],
    ["a NULL title", { ...TASK_ROW, title: null }],
    ["a carry count below SMALLINT", { ...TASK_ROW, carry_count: -32769 }],
    ["a non-uuid carried-from id", { ...TASK_ROW, carried_from_task_id: "task-1" }],
  ])("tasks: %s", (_label, row) => {
    expect(() => toPlannerBaselineTask(row)).toThrow(PlannerLegacyValueError);
  });

  it("boundary values are carried, not rejected: 128-code-point subject key, 32-code-point codes, SMALLINT extremes, empty strings", () => {
    const t = toPlannerBaselineTask({ ...TASK_ROW, subject_key: "𝕏".repeat(128), type: "", status: "z".repeat(32), carry_count: -32768, sort_order: 32767, title: "" });
    expect([t.subjectKey?.length, t.type, t.status.length, t.carryCount, t.sortOrder, t.title]).toEqual([256, "", 32, -32768, 32767, ""]);
    const d = toPlannerBaselineProgramDay({ ...DAY_ROW, phase: "", day_number: -32768, day_date: PLANNER_LEGACY_UNREPRESENTABLE });
    expect([d.phase, d.dayNumber, d.dayDate]).toEqual(["", -32768, PLANNER_LEGACY_UNREPRESENTABLE]);
  });

  it("the SQL builders refuse an unsafe column reference", () => {
    expect(() => plannerLegacyDateSql("date; DROP TABLE tasks")).toThrow(/unsafe column/);
    expect(() => plannerLegacyTimestampSql("x)--")).toThrow(/unsafe column/);
    expect(plannerProgramDaySelectSql("d")).toContain("d.date");
    expect(plannerTaskSelectSql("t")).toContain("t.topic_key");
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// 3 + 4. A real database
// ---------------------------------------------------------------------------------------------------------------------

interface DisposableDb {
  readonly sql: postgres.Sql;
  readonly engine: string;
  close(): Promise<void>;
}

/** Its OWN database: a PG17 scratch database on the live lane, else the embedded engine (never a shared live DB). */
async function disposableDb(prefix: string): Promise<DisposableDb> {
  if (W8_LIVE_PG_REQUIRED) {
    const scratch = await createPlannerScratchDatabase(prefix);
    return { sql: scratch.sql, engine: "live-pg17", close: () => scratch.drop() };
  }
  const saved = { test: process.env.TEST_PLANNER_DATABASE_URL, main: process.env.PLANNER_DATABASE_URL };
  delete process.env.TEST_PLANNER_DATABASE_URL;
  delete process.env.PLANNER_DATABASE_URL;
  // the helper reads the variables synchronously, before its first await
  const pending = createTestPlannerDatabase();
  if (saved.test !== undefined) process.env.TEST_PLANNER_DATABASE_URL = saved.test;
  if (saved.main !== undefined) process.env.PLANNER_DATABASE_URL = saved.main;
  const db = await pending;
  if (db.isRealPostgres) {
    await db.close();
    throw new Error("expected the embedded engine for a CHECK-dropping test");
  }
  return { sql: db.sql, engine: db.engine, close: () => db.close() };
}

/** The legacy CHECKs a pre-CHECK table or an import does not have (the FKs and unique indexes stay). */
const LEGACY_CHECKS = [
  "ALTER TABLE program_days DROP CONSTRAINT program_days_day_number_check",
  "ALTER TABLE program_days DROP CONSTRAINT program_days_phase_check",
  "ALTER TABLE tasks DROP CONSTRAINT tasks_type_check",
  "ALTER TABLE tasks DROP CONSTRAINT tasks_status_check",
  "ALTER TABLE tasks DROP CONSTRAINT tasks_subject_key_check",
  "ALTER TABLE tasks DROP CONSTRAINT tasks_target_questions_check",
];

/** A golden token back to a concrete legacy column value (`UNREPRESENTABLE` → `infinity`); bound as text, cast in SQL. */
const dateValue = (token: string): string => (token === PLANNER_LEGACY_UNREPRESENTABLE ? "infinity" : token);
const tsValue = (token: string | null): string | null => (token === null ? null : token === PLANNER_LEGACY_UNREPRESENTABLE ? "infinity" : token);

async function insertDay(sql: postgres.Sql, userId: string, d: PlannerBaselineProgramDay): Promise<void> {
  await sql`
    INSERT INTO program_days (id, user_id, date, day_number, phase, is_buffer, is_exam_day, is_rest_day, note, edited_at, edit_note, closed_at, created_at, updated_at)
    VALUES (${d.programDayId}::uuid, ${userId}::uuid, ${dateValue(d.dayDate)}::text::date, ${d.dayNumber}, ${d.phase}, ${d.isBuffer}, ${d.isExamDay}, ${d.isRestDay},
            ${d.note}, ${tsValue(d.editedAt)}::text::timestamptz, ${d.editNote}, ${tsValue(d.closedAt)}::text::timestamptz,
            ${tsValue(d.createdAt)}::text::timestamptz, ${tsValue(d.updatedAt)}::text::timestamptz)
  `;
}

async function insertTask(sql: postgres.Sql, userId: string, t: PlannerBaselineTask, rawTopicKey: string | null): Promise<void> {
  await sql`
    INSERT INTO tasks (id, user_id, program_day_id, subject_key, topic_key, type, title, target_questions, status, carried_from_task_id, carry_count, sort_order, completed_at, cancel_note, created_at, updated_at)
    VALUES (${t.taskId}::uuid, ${userId}::uuid, ${t.programDayId}::uuid, ${t.subjectKey}, ${rawTopicKey}, ${t.type}, ${t.title}, ${t.targetQuestions}, ${t.status},
            ${t.carriedFromTaskId}::uuid, ${t.carryCount}, ${t.sortOrder}, ${tsValue(t.completedAt)}::text::timestamptz, ${t.cancelNote},
            ${tsValue(t.createdAt)}::text::timestamptz, ${tsValue(t.updatedAt)}::text::timestamptz)
  `;
}

describe("W8-B legacy values — the W8-C baseline golden round-trips through a real database", () => {
  let db: DisposableDb;

  beforeAll(async () => {
    db = await disposableDb("w8b_golden");
    for (const stmt of LEGACY_CHECKS) await db.sql.unsafe(stmt);
  });
  afterAll(async () => {
    await db?.close();
  });

  it("the raw golden rows come back EXACTLY as validResponses[0] (raw text, digests, T22 tokens, rowSha256, positions, cursor)", async () => {
    const golden = baselineGolden.validResponses[0]!;
    expect(golden.limit).toBe(2);
    const [first, second] = golden.response.learners;
    expect(golden.response.nextAfterUserId).toBe(second!.userId);

    // learner 1: every golden row; the oversize topic key's raw value is the golden topicKeyForms entry with that digest
    for (const d of first!.days) await insertDay(db.sql, first!.userId, d);
    const rawTopicKey = (t: PlannerBaselineTask): string | null => {
      if (t.topicKeyOversize === null) return t.topicKey;
      const form = digestGolden.topicKeyForms.find((f) => f.topicKeyOversize?.sha256 === t.topicKeyOversize!.sha256);
      if (!form) throw new Error(`no raw topic key for ${t.taskId}`);
      return form.raw;
    };
    const ordered = [...first!.tasks].sort((a, b) => Number(a.carriedFromTaskId !== null) - Number(b.carriedFromTaskId !== null));
    for (const t of ordered) await insertTask(db.sql, first!.userId, t, rawTopicKey(t));
    await db.sql`INSERT INTO planner_stream (user_id, last_sequence) VALUES (${first!.userId}::uuid, ${first!.plannerStreamPosition})`;
    await db.sql`INSERT INTO planner_fact_stream (user_id, last_sequence) VALUES (${first!.userId}::uuid, ${first!.plannerFactStreamPosition})`;
    // learner 2: no rows, a stream row at 0; a third learner (stream-only) makes learner 2 a non-final page end
    expect([second!.days.length, second!.tasks.length, second!.plannerStreamPosition, second!.plannerFactStreamPosition]).toEqual([0, 0, 0, 0]);
    await db.sql`INSERT INTO planner_stream (user_id, last_sequence) VALUES (${second!.userId}::uuid, 0)`;
    await db.sql`INSERT INTO planner_fact_stream (user_id, last_sequence) VALUES ('00000000-0000-4000-8000-0000008c0003'::uuid, 4)`;

    const source = createPlannerBaselineSource(db.sql);
    const page = await source.getPlannerBaselinePage({ limit: golden.limit });
    expect(byId(page)).toEqual(byId(golden.response));
    expect(validateResponse(page), JSON.stringify(validateResponse.errors)).toBe(true);
    expect(isGetPlannerBaselineResponse(page)).toBe(true);
    expect(hasPlannerBaselinePageOrder(page, golden.limit)).toBe(true);
    expect(page.learners.every(hasPlannerBaselineRowIntegrity)).toBe(true);

    // inside a learner: days by (date, id) — infinity last — and tasks in the T4 order (day date, sort_order, id)
    expect(page.learners[0]!.days.map((d) => d.dayDate)).toEqual(["0001-01-01", "2026-07-19", "2026-07-20", "2026-07-21", PLANNER_LEGACY_UNREPRESENTABLE]);
    const dayDate = new Map(page.learners[0]!.days.map((d) => [d.programDayId, d.dayDate]));
    const keys = page.learners[0]!.tasks.map((t) => [dayDate.get(t.programDayId)!, t.sortOrder, t.taskId] as const);
    const sorted = [...keys].sort((a, b) => (a[0] !== b[0] ? (a[0] < b[0] ? -1 : 1) : a[1] !== b[1] ? a[1] - b[1] : a[2].localeCompare(b[2])));
    expect(keys).toEqual(sorted);

    // the continuation page carries the remaining learner and ends the keyset
    const rest = await source.getPlannerBaselinePage({ afterUserId: page.nextAfterUserId!, limit: 10 });
    expect(rest).toEqual({
      learners: [{ userId: "00000000-0000-4000-8000-0000008c0003", plannerStreamPosition: 0, plannerFactStreamPosition: 4, days: [], tasks: [] }],
      nextAfterUserId: null,
    });
  });
});

describe("W8-B legacy values — values no legacy writer can turn into a fact are still returned losslessly (T22)", () => {
  let db: DisposableDb;
  const U = "00000000-0000-4000-8000-0000008b0002";
  const id = (n: number) => `00000000-0000-4000-8000-0000008b${n.toString(16).padStart(4, "0")}`;

  beforeAll(async () => {
    db = await disposableDb("w8b_t22");
    for (const stmt of LEGACY_CHECKS) await db.sql.unsafe(stmt);
  });
  afterAll(async () => {
    await db?.close();
  });

  it("day_number 83, an out-of-set phase, infinity / BC / five-digit-year values, 64 KiB notes and a 300-code-point topic key", async () => {
    const note64k = "ğ".repeat(32 * 1024); // 64 KiB of UTF-8
    const topic300 = "k".repeat(300);
    const title250 = "Başlık-".repeat(36).slice(0, 250);
    await db.sql.unsafe(`
      INSERT INTO program_days (id, user_id, date, day_number, phase, note, edited_at, edit_note, closed_at, created_at, updated_at) VALUES
        ('${id(0xd001)}', '${U}', DATE '2026-07-20', 83, 'legacy', NULL, NULL, NULL, NULL, TIMESTAMPTZ '2026-07-15 06:00:00.123456+00', TIMESTAMPTZ '2026-07-15 06:00:00+03'),
        ('${id(0xd002)}', '${U}', 'infinity'::date, 1, 'temel', '${note64k}', '0044-03-15 12:00:00+00 BC'::timestamptz, '', 'infinity'::timestamptz, 'infinity'::timestamptz, '-infinity'::timestamptz),
        ('${id(0xd003)}', '${U}', '0044-03-15 BC'::date, -1, '', NULL, '10000-01-01 00:00:00+00'::timestamptz, NULL, NULL, '0001-01-01 00:00:00+00'::timestamptz, '9999-12-31 23:59:59.999999+00'::timestamptz),
        ('${id(0xd004)}', '${U}', '10000-01-01'::date, 32767, 'sinav', NULL, NULL, NULL, NULL, TIMESTAMPTZ '2026-07-15 06:00:00+00', TIMESTAMPTZ '2026-07-15 06:00:00+00'),
        ('${id(0xd005)}', '${U}', '-infinity'::date, 2, 'temel', NULL, NULL, NULL, NULL, TIMESTAMPTZ '2026-07-15 06:00:00+00', TIMESTAMPTZ '2026-07-15 06:00:00+00')
    `);
    await db.sql.unsafe(`
      INSERT INTO tasks (id, user_id, program_day_id, subject_key, topic_key, type, title, target_questions, status, carry_count, sort_order, completed_at, cancel_note, created_at, updated_at) VALUES
        ('${id(0xe001)}', '${U}', '${id(0xd001)}', 'matematik', '${topic300}', 'legacy_type', '${title250}', 5, 'iptal', 0, 1, NULL, '${note64k}', 'infinity'::timestamptz, TIMESTAMPTZ '2026-07-15 06:00:00+00'),
        ('${id(0xe002)}', '${U}', '${id(0xd001)}', NULL, NULL, '', '', -7, 'bilinmeyen', -2, -3, '0100-01-01 00:00:00+00 BC'::timestamptz, NULL, TIMESTAMPTZ '2026-07-15 06:00:00+00', TIMESTAMPTZ '2026-07-15 06:00:00+00')
    `);

    const page = await createPlannerBaselineSource(db.sql).getPlannerBaselinePage({ limit: 10 });
    expect(validateResponse(page), JSON.stringify(validateResponse.errors)).toBe(true);
    expect(page.learners.every(hasPlannerBaselineRowIntegrity)).toBe(true);
    const [l] = page.learners;
    expect(l!.userId).toBe(U);
    expect([l!.plannerStreamPosition, l!.plannerFactStreamPosition]).toEqual([0, 0]);
    const UN = PLANNER_LEGACY_UNREPRESENTABLE;
    expect(l!.days.map((d) => [d.programDayId, d.dayDate, d.dayNumber, d.phase, d.editedAt, d.closedAt, d.createdAt, d.updatedAt])).toEqual([
      [id(0xd005), UN, 2, "temel", null, null, "2026-07-15T06:00:00.000000Z", "2026-07-15T06:00:00.000000Z"],
      [id(0xd003), UN, -1, "", UN, null, "0001-01-01T00:00:00.000000Z", "9999-12-31T23:59:59.999999Z"],
      [id(0xd001), "2026-07-20", 83, "legacy", null, null, "2026-07-15T06:00:00.123456Z", "2026-07-15T03:00:00.000000Z"],
      [id(0xd004), UN, 32767, "sinav", null, null, "2026-07-15T06:00:00.000000Z", "2026-07-15T06:00:00.000000Z"],
      [id(0xd002), UN, 1, "temel", UN, UN, UN, UN],
    ]);
    const big = l!.days.find((d) => d.programDayId === id(0xd002))!;
    expect(big.note).toBe(note64k);
    expect(big.noteDigest).toEqual(plannerTextDigest(note64k));
    expect(big.noteDigest!.length).toBe(65536);
    expect([big.editNote, big.editNoteDigest]).toEqual(["", plannerTextDigest("")]);

    expect(l!.tasks.map((t) => [t.taskId, t.subjectKey, t.topicKey, t.type, t.status, t.targetQuestions, t.carryCount, t.sortOrder, t.completedAt, t.createdAt])).toEqual([
      [id(0xe002), null, null, "", "bilinmeyen", -7, -2, -3, UN, "2026-07-15T06:00:00.000000Z"],
      [id(0xe001), "matematik", null, "legacy_type", "iptal", 5, 0, 1, null, UN],
    ]);
    const t1 = l!.tasks.find((t) => t.taskId === id(0xe001))!;
    expect(t1.topicKeyOversize).toEqual(plannerTextDigest(topic300));
    expect([t1.title, t1.titleDigest]).toEqual([title250, plannerTextDigest(title250)]);
    expect([t1.cancelNote, t1.cancelNoteDigest]).toEqual([note64k, plannerTextDigest(note64k)]);

    // the fact row state W8-P builds from the SAME projected rows carries the same rowSha256 as the baseline rows
    const dayRows = (await db.sql.unsafe(`SELECT ${plannerProgramDaySelectSql()} FROM program_days WHERE user_id = '${U}'`)) as unknown as Array<Record<string, unknown>>;
    const taskRows = (await db.sql.unsafe(`SELECT ${plannerTaskSelectSql()} FROM tasks WHERE user_id = '${U}'`)) as unknown as Array<Record<string, unknown>>;
    expect(dayRows).toHaveLength(5);
    expect(taskRows).toHaveLength(2);
    for (const r of dayRows) {
      const baseline = l!.days.find((d) => d.programDayId === r.id)!;
      expect(computePlannerProgramDayRowSha256(programDayRowStateFromRow(r))).toBe(baseline.rowSha256);
    }
    for (const r of taskRows) {
      const baseline = l!.tasks.find((t) => t.taskId === r.id)!;
      expect(computePlannerTaskRowSha256(taskRowStateFromRow(r))).toBe(baseline.rowSha256);
    }
  });

  it("a subject key longer than 128 code points cannot be carried: the page fails closed instead of truncating", async () => {
    const V = "00000000-0000-4000-8000-0000008b0003";
    await db.sql.unsafe(`INSERT INTO program_days (id, user_id, date, day_number, phase) VALUES ('${id(0xd101)}', '${V}', DATE '2026-07-21', 7, 'temel')`);
    await db.sql.unsafe(
      `INSERT INTO tasks (id, user_id, program_day_id, subject_key, type, title, sort_order) VALUES ('${id(0xe101)}', '${V}', '${id(0xd101)}', '${"s".repeat(129)}', 'tekrar', 'x', 1)`,
    );
    await expect(createPlannerBaselineSource(db.sql).getPlannerBaselinePage({ afterUserId: U, limit: 1 })).rejects.toThrow(PlannerLegacyValueError);
  });
});
