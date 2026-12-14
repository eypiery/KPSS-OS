/**
 * @fileoverview W8-P — `planner-fact-legacy-values` (WAVE8_EXECUTION_BRIEF §4 W8-P, T22, T19, T6): which legacy row
 * values reach the two Planner facts, proven ONLY through the real repository writers called directly (never by SQL
 * alone), on this file's OWN disposable database:
 *  - default: a private PGlite engine from `createTestPlannerDatabase()`, called with `TEST_PLANNER_DATABASE_URL` and
 *    `PLANNER_DATABASE_URL` unset (W8-B `planner-legacy-values.test.ts` `disposableDb` guard); a real Postgres there
 *    throws, so the CHECK drops below never reach a shared database;
 *  - `W8_LIVE_PG_REQUIRED=1`: a scratch database on the PG17 lane (`support/w8-live-pg-lane.ts`, W8-B), never a skip.
 *
 * Two groups, because `planner.day.changed` v1 validates every written day (dayNumber 1..82, `phase` enum, task
 * `type` / `status` enums; `materialize-planner-day-changed.ts` throws → rollback):
 *  1. **Reachable legacy values → valid facts (≤ 8 192 B).** (i) a task in a contract-valid day with `type`
 *     `'legacy_type'` (`tasks_type_check` dropped on THIS database), status `iptal`, a 300-code-point `topic_key`, a
 *     64 KiB `cancel_note`, a 250-code-point title and `created_at = 'infinity'`, rewritten by `setTaskStatus` with the
 *     same status and note (no `planner.day.changed`, the write commits); (ii) a contract-valid day with
 *     `created_at = 'infinity'`, a BC `edited_at` and a 64 KiB `note`, sealed by `sealDay` (no CHECK dropped); (iii) a
 *     day whose `date` is `'infinity'` (no CHECK dropped), declared a rest day by `declareRestDay`: W4-L D8 keeps such
 *     a day out of `planner.day.changed` and never blocks the write, so the write COMMITS and its facts carry the
 *     `UNREPRESENTABLE` date token. DECISION W8-P-1: the brief listed `date = 'infinity'` + `sealDay` under group 2. The
 *     row value is reachable (D8); what fails is the CALL: postgres.js cannot bind the string `'infinity'` as a `date`
 *     parameter (`RangeError` at parameter serialization, before any statement runs), while PGlite binds it and the
 *     seal commits. An engine-dependent argument failure proves nothing about facts, so the value is proven through a
 *     writer whose arguments are ids only.
 *  2. **Unreachable legacy values → atomic rollback, as in legacy.** `program_days_day_number_check` and
 *     `program_days_phase_check` dropped on THIS database; a day with `day_number = 83` and a day with `phase =
 *     'legacy'`, each sealed by `sealDay`: each call throws, and no row, outbox row, fact, `planner_stream` or
 *     `planner_fact_stream` sequence changes. Losslessness for these values is B's baseline route and A's V020.
 * Every fact is Ajv-valid, passes the source fence, and its row state equals this file's own raw-SQL oracle (Node
 * `crypto` digests), not the production projection.
 */

import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import {
  PLANNER_FACT_MAX_SERIALIZED_BYTES,
  validatePlannerProgramDayStateChangedEvent,
  validatePlannerTaskStateChangedEvent,
  type PlannerProgramDayDto,
  type PlannerProgramDayStateChangedEvent,
  type PlannerTaskStateChangedEvent,
} from "@kpss/contracts";
import { createTestPlannerDatabase } from "./test-pg-helper.js";
import { createPlannerScratchDatabase, W8_LIVE_PG_REQUIRED } from "./support/w8-live-pg-lane.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { readPlannerStreamSequence } from "../events/planner-stream.js";
import { readPlannerFactStreamSequence } from "../events/planner-fact-stream.js";
import { checkPlannerSourceRow } from "../events/planner-source-contract.js";
import type { OutboxRow } from "../events/planner-outbox-store.js";

type Fact = PlannerTaskStateChangedEvent | PlannerProgramDayStateChangedEvent;
type Json = Record<string, unknown>;

const TASK_TYPE = "planner.task.state.changed";
const DAY_TYPE = "planner.program-day.state.changed";
const TOKEN = "UNREPRESENTABLE";

let sql: postgres.Sql;
let close: () => Promise<void>;
let repo: PostgresPlannerRepository;
let ajvFor: (type: string) => ((v: unknown) => boolean) & { errors?: unknown };

beforeAll(async () => {
  if (W8_LIVE_PG_REQUIRED) {
    const scratch = await createPlannerScratchDatabase("w8p_legacy");
    sql = scratch.sql;
    close = () => scratch.drop();
  } else {
    // Never a shared live DB: this file drops legacy CHECKs and leaves out-of-contract rows behind.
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
    sql = db.sql;
    close = () => db.close();
  }
  repo = new PostgresPlannerRepository(sql);
  const { resolveGraph } = await import("../../../../contracts/codegen/resolve.mjs");
  const { def } = await resolveGraph();
  const schemas: Record<string, [string, string]> = {
    [TASK_TYPE]: ["events/planner-task-state-changed.v1.json", "PlannerTaskStateChangedEvent"],
    [DAY_TYPE]: ["events/planner-program-day-state-changed.v1.json", "PlannerProgramDayStateChangedEvent"],
  };
  ajvFor = (type) => def(schemas[type][0], schemas[type][1]) as ((v: unknown) => boolean) & { errors?: unknown };
}, 120_000);

afterAll(async () => {
  await close?.();
});

// ---------------------------------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------------------------------

function digest(text: string | null): { length: number; sha256: string } | null {
  if (text === null) return null;
  const bytes = Buffer.from(text, "utf8");
  return { length: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.keys(v as Json).sort().map((k) => [k, sortKeys((v as Json)[k])]));
  return v;
}

const sha256OfState = (state: Json) => createHash("sha256").update(Buffer.from(JSON.stringify(sortKeys(state)), "utf8")).digest("hex");

const tsSql = (c: string) =>
  `CASE WHEN ${c} IS NULL THEN NULL WHEN (${c} AT TIME ZONE 'UTC') >= TIMESTAMP '0001-01-01 00:00:00' AND (${c} AT TIME ZONE 'UTC') < TIMESTAMP '10000-01-01 00:00:00' ` +
  `THEN to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ELSE '${TOKEN}' END`;
const dateSql = (c: string) => `CASE WHEN ${c} >= DATE '0001-01-01' AND ${c} <= DATE '9999-12-31' THEN to_char(${c}, 'YYYY-MM-DD') ELSE '${TOKEN}' END`;

function stateOf(payload: Json): Json {
  const { cause: _c, rowSha256: _r, carryInput: _ci, reconcileInput: _ri, ...state } = payload;
  void _c;
  void _r;
  void _ci;
  void _ri;
  return state;
}

/** The learner's facts after `before`, each checked (Ajv, concrete validator, source fence, size). */
async function factsAfter(userId: string, before: number): Promise<Fact[]> {
  const rows = await sql<{ event_id: string; envelope: unknown; event_type: string; aggregate_type: string; aggregate_id: string; contract_version: string }[]>`
    SELECT event_id::text AS event_id, envelope, event_type, aggregate_type, aggregate_id, contract_version
    FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_facts'
  `;
  const facts = rows
    .map((r) => {
      const env = (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as Fact;
      const validate = ajvFor(env.type);
      expect(validate(env), JSON.stringify(validate.errors)).toBe(true);
      expect(env.type === TASK_TYPE ? validatePlannerTaskStateChangedEvent(env) : validatePlannerProgramDayStateChangedEvent(env)).toBe(true);
      expect(Buffer.byteLength(JSON.stringify(env), "utf8")).toBeLessThanOrEqual(PLANNER_FACT_MAX_SERIALIZED_BYTES);
      expect(
        checkPlannerSourceRow({
          eventId: r.event_id,
          eventType: r.event_type,
          contractVersion: r.contract_version,
          aggregateType: r.aggregate_type,
          aggregateId: r.aggregate_id,
          envelope: env,
          createdAt: new Date().toISOString(),
          attemptCount: 0,
        } as OutboxRow),
      ).toEqual({ ok: true });
      return env;
    })
    .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
  expect(facts.map((f) => f.aggregateVersion)).toEqual(facts.map((_, i) => i + 1));
  return facts.filter((f) => f.aggregateVersion > before);
}

async function dayChangedCount(userId: string): Promise<number> {
  const [{ n }] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM domain_outbox WHERE aggregate_id = ${userId} AND event_type = 'planner.day.changed'
  `;
  return Number(n);
}

async function footprint(userId: string) {
  const [{ n: outbox }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM domain_outbox WHERE aggregate_id = ${userId}`;
  const days = await sql<{ id: string; closed: boolean }[]>`
    SELECT id::text AS id, (closed_at IS NOT NULL) AS closed FROM program_days WHERE user_id = ${userId}::uuid ORDER BY id
  `;
  const [{ n: tasks }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tasks WHERE user_id = ${userId}::uuid`;
  return {
    outbox: Number(outbox),
    tasks: Number(tasks),
    days: days.map((d) => `${d.id}:${d.closed}`),
    plannerStream: await readPlannerStreamSequence(sql, userId),
    factStream: await readPlannerFactStreamSequence(sql, userId),
  };
}

/** A contract-valid day imported by the real writer (its own facts precede the step under test). */
async function importedDay(userId: string, date: string, dayNumber: number): Promise<PlannerProgramDayDto> {
  const day: PlannerProgramDayDto = {
    id: randomUUID(),
    userId,
    date,
    dayNumber,
    phase: "gelisim",
    isBuffer: false,
    isExamDay: false,
    isRestDay: false,
    note: null,
    closedAt: null,
    tasks: [],
  };
  await repo.importProgram(userId, [day]);
  return day;
}

// ---------------------------------------------------------------------------------------------------------------------
// Group 1 — reachable legacy values → valid facts
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-P legacy values — reachable values reach valid facts (≤ 8 192 B)", () => {
  it("(i) task: raw legacy type, oversize topic key, 64 KiB cancel note, 250-code-point title and an infinity created_at, via setTaskStatus", async () => {
    await sql.unsafe(`ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_type_check`);
    const userId = randomUUID();
    const day = await importedDay(userId, "2026-08-10", 27);
    const taskId = randomUUID();
    const topicKey = "ğ".repeat(150) + "\u{1F4DA}".repeat(150); // 300 code points
    const cancelNote = "n".repeat(65536);
    const title = "Ş".repeat(125) + "\u{1F9EA}".repeat(125); // 250 code points
    await sql.unsafe(
      `INSERT INTO tasks (id, user_id, program_day_id, type, title, status, cancel_note, topic_key, sort_order, created_at)
       VALUES ('${taskId}'::uuid, '${userId}'::uuid, '${day.id}'::uuid, 'legacy_type', '${title}', 'iptal', '${cancelNote}', '${topicKey}', 1, 'infinity')`,
    );
    const before = await readPlannerFactStreamSequence(sql, userId);
    const dayChanged = await dayChangedCount(userId);

    await repo.setTaskStatus(userId, taskId, { status: "iptal", cancelNote });

    // the status did not change: no planner.day.changed, and the write committed with exactly one task fact
    expect(await dayChangedCount(userId)).toBe(dayChanged);
    const facts = await factsAfter(userId, before);
    expect(facts).toHaveLength(1);
    const f = facts[0] as PlannerTaskStateChangedEvent;
    expect(f.type).toBe(TASK_TYPE);
    const expected: Json = {
      userId,
      taskId,
      programDayId: day.id,
      subjectKey: null,
      topicKey: null,
      topicKeyOversize: digest(topicKey),
      type: "legacy_type",
      title: digest(title),
      targetQuestions: null,
      status: "iptal",
      carriedFromTaskId: null,
      carryCount: 0,
      sortOrder: 1,
      completedAt: null,
      cancelNote: digest(cancelNote),
      createdAt: TOKEN,
      updatedAt: f.payload.updatedAt,
    };
    expect(f.payload.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
    expect(stateOf(f.payload as unknown as Json)).toEqual(expected);
    expect(f.payload.rowSha256).toBe(sha256OfState(expected));
    expect(f.payload).toMatchObject({ cause: "task_status_set", carryInput: null, reconcileInput: null });
    expect(JSON.stringify(f)).not.toContain("nnnnnnnn");
  });

  it("(ii) day: an infinity created_at, a BC edited_at and a 64 KiB note, via sealDay (no CHECK dropped)", async () => {
    const userId = randomUUID();
    const dayId = randomUUID();
    const note = "ü".repeat(32768); // 65 536 bytes
    await sql.unsafe(
      `INSERT INTO program_days (id, user_id, date, day_number, phase, note, created_at, edited_at)
       VALUES ('${dayId}'::uuid, '${userId}'::uuid, DATE '2026-08-11', 28, 'deneme', '${note}', 'infinity', TIMESTAMPTZ '0044-03-15 12:00:00+00 BC')`,
    );
    const before = await readPlannerFactStreamSequence(sql, userId);
    expect(await repo.sealDay(userId, "2026-08-11")).toBe(true);
    const facts = await factsAfter(userId, before);
    expect(facts).toHaveLength(1);
    const f = facts[0] as PlannerProgramDayStateChangedEvent;
    const [{ closed }] = (await sql.unsafe(`SELECT ${tsSql("closed_at")} AS closed FROM program_days WHERE id = '${dayId}'::uuid`)) as unknown as Array<{ closed: string }>;
    const expected: Json = {
      userId,
      programDayId: dayId,
      dayDate: "2026-08-11",
      dayNumber: 28,
      phase: "deneme",
      isBuffer: false,
      isExamDay: false,
      isRestDay: false,
      note: digest(note),
      editNote: null,
      editedAt: TOKEN,
      closedAt: closed,
      createdAt: TOKEN,
      updatedAt: f.payload.updatedAt,
    };
    expect(stateOf(f.payload as unknown as Json)).toEqual(expected);
    expect(f.payload.rowSha256).toBe(sha256OfState(expected));
    expect(f.payload.cause).toBe("sealed");
    // the legacy event of the same write is still emitted (the day is contract-valid for planner.day.changed)
    expect(await dayChangedCount(userId)).toBe(1);
  });

  it("(iii) day: a date of 'infinity' (no CHECK dropped) — W4-L D8 keeps it out of planner.day.changed, a rest day on it commits and its facts carry the UNREPRESENTABLE date token (DECISION W8-P-1)", async () => {
    const userId = randomUUID();
    const dayId = randomUUID();
    const taskId = randomUUID();
    const next = await importedDay(userId, "2026-08-20", 41);
    await sql.unsafe(
      `INSERT INTO program_days (id, user_id, date, day_number, phase) VALUES ('${dayId}'::uuid, '${userId}'::uuid, 'infinity', 40, 'temel')`,
    );
    await sql.unsafe(
      `INSERT INTO tasks (id, user_id, program_day_id, type, title, sort_order) VALUES ('${taskId}'::uuid, '${userId}'::uuid, '${dayId}'::uuid, 'tekrar', 'W8-P sonsuz gün', 1)`,
    );
    const before = await readPlannerFactStreamSequence(sql, userId);
    const dayChanged = await dayChangedCount(userId);

    await repo.declareRestDay(userId, dayId);

    // planner.day.changed: only the receiving (representable) day; the infinity day is left out (W4-L D8)
    expect(await dayChangedCount(userId)).toBe(dayChanged + 1);
    const facts = await factsAfter(userId, before);
    // T4 order: task facts by the day date token ("2026-08-20" < "UNREPRESENTABLE"), then the rest day's fact
    expect(facts.map((f) => f.type)).toEqual([TASK_TYPE, TASK_TYPE, DAY_TYPE]);
    const [child, source, restDay] = facts as [PlannerTaskStateChangedEvent, PlannerTaskStateChangedEvent, PlannerProgramDayStateChangedEvent];
    expect(child.payload).toMatchObject({ programDayId: next.id, carriedFromTaskId: taskId, carryCount: 0, cause: "rest_day" });
    expect(source.payload).toMatchObject({ taskId, programDayId: dayId, status: "devredildi", carryInput: null, cause: "rest_day" });
    expect(restDay.payload).toMatchObject({ programDayId: dayId, dayDate: TOKEN, dayNumber: 40, isRestDay: true, cause: "rest_day" });
    const [row] = (await sql.unsafe(`SELECT ${dateSql("date")} AS d FROM program_days WHERE id = '${dayId}'::uuid`)) as unknown as Array<{ d: string }>;
    expect(row.d).toBe(TOKEN);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Group 2 — unreachable legacy values → atomic rollback
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-P legacy values — values planner.day.changed v1 cannot carry roll the write back atomically, as in legacy", () => {
  it("day_number = 83 and phase = 'legacy' (CHECKs dropped on THIS database): sealDay throws and nothing changes", async () => {
    await sql.unsafe(`ALTER TABLE program_days DROP CONSTRAINT IF EXISTS program_days_day_number_check`);
    await sql.unsafe(`ALTER TABLE program_days DROP CONSTRAINT IF EXISTS program_days_phase_check`);
    const cases: Array<{ name: string; date: string; dayNumber: number; phase: string }> = [
      { name: "day_number = 83", date: "2026-09-10", dayNumber: 83, phase: "temel" },
      { name: "phase = 'legacy'", date: "2026-09-11", dayNumber: 51, phase: "legacy" },
    ];
    for (const c of cases) {
      const userId = randomUUID();
      // a prior real write gives both streams a non-zero position, so "unchanged" is not vacuous
      await importedDay(userId, "2026-08-01", 18);
      await sql.unsafe(
        `INSERT INTO program_days (id, user_id, date, day_number, phase) VALUES ('${randomUUID()}'::uuid, '${userId}'::uuid, DATE '${c.date}', ${c.dayNumber}, '${c.phase}')`,
      );
      const before = await footprint(userId);
      expect(before.factStream, c.name).toBeGreaterThan(0);
      expect(before.plannerStream, c.name).toBeGreaterThan(0);

      await expect(repo.sealDay(userId, c.date), c.name).rejects.toThrow();

      expect(await footprint(userId), c.name).toEqual(before);
    }
  });
});
