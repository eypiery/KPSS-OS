/**
 * @fileoverview W8-P — `planner-fact-producer` (WAVE8_EXECUTION_BRIEF §4 W8-P, §2 T4, T6, C19): the two W8 Planner
 * facts (`planner.task.state.changed` v1, `planner.program-day.state.changed` v1) produced by the REAL Postgres
 * repository writers (embedded PGlite under `npm test`, a live PostgreSQL when `TEST_PLANNER_DATABASE_URL` is set).
 *
 * Proves, per writer: exactly one fact per row a statement really wrote, in the SAME transaction, on the learner's
 * gapless `planner_fact_stream`; task facts before day facts, each group in the T4 order; the recorded inputs exactly
 * where T4 puts them (carry source / reconcile) and nowhere else (rest day, C19); nothing for a write that wrote nothing
 * (re-import, second seal, dedupe hit, re-run carry); a rollback leaves no fact and consumes no sequence; and every fact's
 * row state and `rowSha256` equal an INDEPENDENT oracle: this file's own raw-SQL read of the row with a hand-written
 * column → field mapping and a Node `crypto` digest over this file's own canonical JSON (never the production
 * projection `domain/planner-legacy-values.ts`), plus W8-B's baseline page (`snapshot@W == replay(1..W)`, same
 * `rowSha256` per row). Synthetic learners only.
 */

import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  LEARNER_PLANNER_FACTS_AGGREGATE_TYPE,
  PLANNER_FACT_MAX_SERIALIZED_BYTES,
  PLANNER_FACT_PRODUCER,
  validatePlannerProgramDayStateChangedEvent,
  validatePlannerTaskStateChangedEvent,
  type PlannerProgramDayDto,
  type PlannerProgramDayStateChangedEvent,
  type PlannerTaskDto,
  type PlannerTaskStateChangedEvent,
} from "@kpss/contracts";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { CanonicalPlannerCurriculumProvider, InMemoryPlannerProgressProvider } from "../adapters/providers.js";
import { createPlannerBaselineSource } from "../adapters/planner-baseline-source.js";
import type { PlannerBaselineLearner } from "../domain/planner-legacy-values.js";
import { readPlannerStreamSequence } from "../events/planner-stream.js";
import { readPlannerFactStreamSequence } from "../events/planner-fact-stream.js";
import { checkPlannerSourceRow } from "../events/planner-source-contract.js";
import type { OutboxRow } from "../events/planner-outbox-store.js";

const curriculum = new CanonicalPlannerCurriculumProvider();
const TASK_TYPE = "planner.task.state.changed";
const DAY_TYPE = "planner.program-day.state.changed";

type Fact = PlannerTaskStateChangedEvent | PlannerProgramDayStateChangedEvent;
type Json = Record<string, unknown>;

let db: TestPostgresInstance;
let repo: PostgresPlannerRepository;
let ajvFor: (type: string) => ((v: unknown) => boolean) & { errors?: unknown };

beforeAll(async () => {
  db = await createTestPlannerDatabase();
  repo = new PostgresPlannerRepository(db.sql);
  const { resolveGraph } = await import("../../../../contracts/codegen/resolve.mjs");
  const { def } = await resolveGraph();
  const schemas: Record<string, [string, string]> = {
    [TASK_TYPE]: ["events/planner-task-state-changed.v1.json", "PlannerTaskStateChangedEvent"],
    [DAY_TYPE]: ["events/planner-program-day-state-changed.v1.json", "PlannerProgramDayStateChangedEvent"],
  };
  ajvFor = (type) => def(schemas[type][0], schemas[type][1]) as ((v: unknown) => boolean) & { errors?: unknown };
});

afterAll(async () => {
  await db?.close();
});

// ---------------------------------------------------------------------------------------------------------------------
// The independent oracle (raw SQL + hand mapping + Node crypto; shares no code with the producer)
// ---------------------------------------------------------------------------------------------------------------------

const TOKEN = "UNREPRESENTABLE";
const dateSql = (c: string) => `CASE WHEN ${c} IS NULL THEN NULL WHEN ${c} >= DATE '0001-01-01' AND ${c} <= DATE '9999-12-31' THEN to_char(${c}, 'YYYY-MM-DD') ELSE '${TOKEN}' END`;
const tsSql = (c: string) =>
  `CASE WHEN ${c} IS NULL THEN NULL WHEN (${c} AT TIME ZONE 'UTC') >= TIMESTAMP '0001-01-01 00:00:00' AND (${c} AT TIME ZONE 'UTC') < TIMESTAMP '10000-01-01 00:00:00' ` +
  `THEN to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ELSE '${TOKEN}' END`;

function digest(text: string | null): { length: number; sha256: string } | null {
  if (text === null) return null;
  const bytes = Buffer.from(text, "utf8");
  return { length: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    return Object.fromEntries(Object.keys(v as Json).sort().map((k) => [k, sortKeys((v as Json)[k])]));
  }
  return v;
}

const sha256OfState = (state: Json) => createHash("sha256").update(Buffer.from(JSON.stringify(sortKeys(state)), "utf8")).digest("hex");

/** The task row's state as the database holds it NOW (own SQL, own mapping). */
async function oracleTask(taskId: string): Promise<Json & { rowSha256: string; dayDate: string }> {
  const rows = (await db.sql.unsafe(
    `SELECT t.id::text AS id, t.user_id::text AS uid, t.program_day_id::text AS pd, t.subject_key AS sk, t.topic_key AS tk,
            t.type AS ty, t.title AS ti, t.target_questions::int AS tq, t.status AS st, t.carried_from_task_id::text AS cf,
            t.carry_count::int AS cc, t.sort_order::int AS so, ${tsSql("t.completed_at")} AS ca, t.cancel_note AS cn,
            ${tsSql("t.created_at")} AS cr, ${tsSql("t.updated_at")} AS up, ${dateSql("d.date")} AS dd
     FROM tasks t JOIN program_days d ON d.id = t.program_day_id WHERE t.id = '${taskId}'::uuid`,
  )) as unknown as Json[];
  expect(rows, `task ${taskId}`).toHaveLength(1);
  const r = rows[0];
  const tk = r.tk as string | null;
  const oversize = tk !== null && [...tk].length > 128;
  const state: Json = {
    userId: r.uid,
    taskId: r.id,
    programDayId: r.pd,
    subjectKey: r.sk,
    topicKey: oversize ? null : tk,
    topicKeyOversize: oversize ? digest(tk) : null,
    type: r.ty,
    title: digest(r.ti as string),
    targetQuestions: r.tq === null ? null : Number(r.tq),
    status: r.st,
    carriedFromTaskId: r.cf,
    carryCount: Number(r.cc),
    sortOrder: Number(r.so),
    completedAt: r.ca,
    cancelNote: digest(r.cn as string | null),
    createdAt: r.cr,
    updatedAt: r.up,
  };
  return { ...state, rowSha256: sha256OfState(state), dayDate: r.dd as string };
}

/** The program day row's state as the database holds it NOW (own SQL, own mapping). */
async function oracleDay(programDayId: string): Promise<Json & { rowSha256: string }> {
  const rows = (await db.sql.unsafe(
    `SELECT id::text AS id, user_id::text AS uid, ${dateSql("date")} AS dd, day_number::int AS dn, phase AS ph,
            is_buffer AS ib, is_exam_day AS ie, is_rest_day AS ir, note AS nt, edit_note AS en,
            ${tsSql("edited_at")} AS ea, ${tsSql("closed_at")} AS cl, ${tsSql("created_at")} AS cr, ${tsSql("updated_at")} AS up
     FROM program_days WHERE id = '${programDayId}'::uuid`,
  )) as unknown as Json[];
  expect(rows, `day ${programDayId}`).toHaveLength(1);
  const r = rows[0];
  const state: Json = {
    userId: r.uid,
    programDayId: r.id,
    dayDate: r.dd,
    dayNumber: Number(r.dn),
    phase: r.ph,
    isBuffer: r.ib,
    isExamDay: r.ie,
    isRestDay: r.ir,
    note: digest(r.nt as string | null),
    editNote: digest(r.en as string | null),
    editedAt: r.ea,
    closedAt: r.cl,
    createdAt: r.cr,
    updatedAt: r.up,
  };
  return { ...state, rowSha256: sha256OfState(state) };
}

function rowStateOf(payload: Json): Json {
  const { cause: _c, rowSha256: _r, carryInput: _ci, reconcileInput: _ri, ...state } = payload;
  void _c;
  void _r;
  void _ci;
  void _ri;
  return state;
}

// ---------------------------------------------------------------------------------------------------------------------
// Fact readers
// ---------------------------------------------------------------------------------------------------------------------

/** Every fact of the learner in stream order, each checked: Ajv + concrete validator + source fence + size + columns. */
async function factsOf(userId: string): Promise<Fact[]> {
  const rows = await db.sql<
    { event_id: string; envelope: unknown; event_type: string; aggregate_type: string; aggregate_id: string; contract_version: string; created_at: unknown }[]
  >`
    SELECT event_id::text AS event_id, envelope, event_type, aggregate_type, aggregate_id, contract_version, created_at
    FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = ${LEARNER_PLANNER_FACTS_AGGREGATE_TYPE}
  `;
  const facts = rows.map((r) => {
    const env = (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as Fact;
    expect(r.event_type).toBe(env.type);
    expect(r.aggregate_type).toBe(env.aggregateType);
    expect(r.aggregate_id).toBe(env.aggregateId);
    expect(r.contract_version).toBe(env.version);
    const validate = ajvFor(env.type);
    expect(validate(env), JSON.stringify(validate.errors)).toBe(true);
    if (env.type === TASK_TYPE) expect(validatePlannerTaskStateChangedEvent(env)).toBe(true);
    else expect(validatePlannerProgramDayStateChangedEvent(env)).toBe(true);
    expect(env.producer).toBe(PLANNER_FACT_PRODUCER);
    expect(env.aggregateId).toBe(userId);
    expect(env.payload.userId).toBe(userId);
    expect(Buffer.byteLength(JSON.stringify(env), "utf8")).toBeLessThanOrEqual(PLANNER_FACT_MAX_SERIALIZED_BYTES);
    const check = checkPlannerSourceRow({
      eventId: r.event_id,
      eventType: r.event_type,
      contractVersion: r.contract_version,
      aggregateType: r.aggregate_type,
      aggregateId: r.aggregate_id,
      envelope: env,
      createdAt: new Date().toISOString(),
      attemptCount: 0,
    } as OutboxRow);
    expect(check).toEqual({ ok: true });
    return env;
  });
  facts.sort((a, b) => a.aggregateVersion - b.aggregateVersion);
  expect(facts.map((f) => f.aggregateVersion)).toEqual(facts.map((_, i) => i + 1));
  expect(await readPlannerFactStreamSequence(db.sql, userId)).toBe(facts.length);
  return facts;
}

/** The facts a write emitted: everything after the fact-stream position captured before it. */
async function factsBy(userId: string, write: () => Promise<unknown>): Promise<Fact[]> {
  const before = await readPlannerFactStreamSequence(db.sql, userId);
  await write();
  return (await factsOf(userId)).filter((f) => f.aggregateVersion > before);
}

const isTask = (f: Fact): f is PlannerTaskStateChangedEvent => f.type === TASK_TYPE;
const isDay = (f: Fact): f is PlannerProgramDayStateChangedEvent => f.type === DAY_TYPE;
const taskIdsOf = (fs: Fact[]) => fs.filter(isTask).map((f) => f.payload.taskId);
const dayIdsOf = (fs: Fact[]) => fs.filter(isDay).map((f) => f.payload.programDayId);

/** Each fact equals the oracle state of its row NOW (row state + digest), and the group order is T4. */
async function expectFactsMatchRows(facts: Fact[]): Promise<void> {
  const firstDay = facts.findIndex(isDay);
  if (firstDay >= 0) expect(facts.slice(firstDay).every(isDay), "task facts precede day facts").toBe(true);
  const taskKeys: Array<[string, number, string]> = [];
  for (const f of facts) {
    if (isTask(f)) {
      const o = await oracleTask(f.payload.taskId);
      const { rowSha256, dayDate, ...state } = o;
      expect(rowStateOf(f.payload as unknown as Json)).toEqual(state);
      expect(f.payload.rowSha256).toBe(rowSha256);
      taskKeys.push([dayDate, f.payload.sortOrder, f.payload.taskId]);
    } else {
      const { rowSha256, ...state } = await oracleDay(f.payload.programDayId);
      expect(rowStateOf(f.payload as unknown as Json)).toEqual(state);
      expect(f.payload.rowSha256).toBe(rowSha256);
    }
  }
  const sortedTasks = [...taskKeys].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)));
  expect(taskKeys).toEqual(sortedTasks);
  const days = facts.filter(isDay).map((f) => [f.payload.dayDate, f.payload.programDayId]);
  expect(days).toEqual([...days].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)));
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------------------------------------

interface TaskSpec {
  type?: PlannerTaskDto["type"];
  targetQuestions?: number | null;
  status?: PlannerTaskDto["status"];
  carryCount?: number;
  sortOrder: number;
}

function day(userId: string, date: string, dayNumber: number, tasks: TaskSpec[], extra: Partial<PlannerProgramDayDto> = {}): PlannerProgramDayDto {
  const id = randomUUID();
  return {
    id,
    userId,
    date,
    dayNumber,
    phase: "temel",
    isBuffer: false,
    isExamDay: false,
    isRestDay: false,
    note: "w8p-day-note",
    closedAt: null,
    ...extra,
    tasks: tasks.map((t) => ({
      id: randomUUID(),
      programDayId: id,
      userId,
      subjectKey: null,
      topicKey: null,
      type: t.type ?? "tekrar",
      title: `W8-P görev ${t.sortOrder}`,
      targetQuestions: t.targetQuestions ?? null,
      status: t.status ?? "bekliyor",
      cancelNote: t.status === "iptal" ? "w8p-cancel" : null,
      carriedFromTaskId: null,
      carryCount: t.carryCount ?? 0,
      sortOrder: t.sortOrder,
      completedAt: null,
    })),
  };
}

async function importedLearner(days: (userId: string) => PlannerProgramDayDto[]): Promise<{ userId: string; program: PlannerProgramDayDto[] }> {
  const userId = randomUUID();
  const program = days(userId);
  await repo.importProgram(userId, program);
  return { userId, program };
}

async function provisioned(): Promise<string> {
  const userId = randomUUID();
  await repo.ensureProvisioned(userId, "2026-07-15", curriculum);
  return userId;
}

async function withCommitTimeFailure(run: () => Promise<void>): Promise<void> {
  await db.sql.unsafe(`
    CREATE OR REPLACE FUNCTION w8p_test_fail_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.title = 'w8p-fail-at-commit' OR NEW.cancel_note = 'w8p-fail-at-commit' THEN
        RAISE EXCEPTION 'w8p-fail-at-commit: injected commit-time failure';
      END IF;
      RETURN NULL;
    END $$
  `);
  await db.sql.unsafe(`DROP TRIGGER IF EXISTS w8p_test_fail_at_commit ON tasks`);
  await db.sql.unsafe(`
    CREATE CONSTRAINT TRIGGER w8p_test_fail_at_commit AFTER INSERT OR UPDATE ON tasks
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION w8p_test_fail_at_commit()
  `);
  try {
    await run();
  } finally {
    await db.sql.unsafe(`DROP TRIGGER IF EXISTS w8p_test_fail_at_commit ON tasks`);
    await db.sql.unsafe(`DROP FUNCTION IF EXISTS w8p_test_fail_at_commit()`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-P producer — ensureProvisioned", () => {
  it("provisioning from 07-15 emits 82 + 399 facts at versions 1..481, gapless: 399 task facts (T4 order) then 82 day facts", async () => {
    const userId = await provisioned();
    const facts = await factsOf(userId);
    expect(facts).toHaveLength(481);
    expect(facts.map((f) => f.aggregateVersion)).toEqual(Array.from({ length: 481 }, (_, i) => i + 1));
    expect(facts.filter(isTask)).toHaveLength(399);
    expect(facts.filter(isDay)).toHaveLength(82);
    expect(facts.slice(0, 399).every(isTask)).toBe(true);
    expect(facts.every((f) => f.payload.cause === "provisioned")).toBe(true);
    for (const f of facts.filter(isTask)) {
      expect(f.payload.carryInput).toBeNull();
      expect(f.payload.reconcileInput).toBeNull();
    }
    // the written rows are exactly the learner's rows, one fact each
    const [{ n: tasks }] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tasks WHERE user_id = ${userId}::uuid`;
    const [{ n: days }] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM program_days WHERE user_id = ${userId}::uuid`;
    expect(new Set(taskIdsOf(facts)).size).toBe(Number(tasks));
    expect(new Set(dayIdsOf(facts)).size).toBe(Number(days));
    await expectFactsMatchRows(facts);
    // planner.day.changed stays as it was (82 days, its own stream)
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(82);
  });

  it("an already-provisioned learner and a learner outside the exam window emit nothing", async () => {
    const userId = await provisioned();
    expect(await factsBy(userId, async () => expect((await repo.ensureProvisioned(userId, "2026-07-15", curriculum)).status).toBe("already_provisioned"))).toEqual([]);
    const outside = randomUUID();
    expect((await repo.ensureProvisioned(outside, "2027-01-01", curriculum)).status).toBe("outside_exam_window");
    expect(await readPlannerFactStreamSequence(db.sql, outside)).toBe(0);
    const [{ n }] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM planner_fact_stream WHERE user_id = ${outside}::uuid`;
    expect(Number(n)).toBe(0);
  });
});

describe("W8-P producer — setTaskStatus", () => {
  it("every status write emits ONE task fact (the UPDATE writes the row even when the status is unchanged)", async () => {
    const { userId, program } = await importedLearner((u) => [day(u, "2026-08-01", 10, [{ sortOrder: 1 }, { sortOrder: 2 }])]);
    const taskId = program[0].tasks[0].id;
    const done = await factsBy(userId, () => repo.setTaskStatus(userId, taskId, { status: "tamamlandi" }));
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ type: TASK_TYPE, payload: { taskId, status: "tamamlandi", cause: "task_status_set", carryInput: null, reconcileInput: null } });
    expect((done[0] as PlannerTaskStateChangedEvent).payload.completedAt).not.toBeNull();
    await expectFactsMatchRows(done);

    const dayStreamBefore = await readPlannerStreamSequence(db.sql, userId);
    const again = await factsBy(userId, () => repo.setTaskStatus(userId, taskId, { status: "tamamlandi" }));
    expect(again).toHaveLength(1);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(dayStreamBefore);
    await expectFactsMatchRows(again);

    const cancelled = await factsBy(userId, () => repo.setTaskStatus(userId, taskId, { status: "iptal", cancelNote: "w8p gizli not" }));
    expect((cancelled[0] as PlannerTaskStateChangedEvent).payload.cancelNote).toEqual(digest("w8p gizli not"));
    expect(JSON.stringify(cancelled)).not.toContain("w8p gizli not");
    await expectFactsMatchRows(cancelled);
  });

  it("an unknown task throws and emits nothing", async () => {
    const { userId } = await importedLearner((u) => [day(u, "2026-08-01", 10, [{ sortOrder: 1 }])]);
    const before = await readPlannerFactStreamSequence(db.sql, userId);
    await expect(repo.setTaskStatus(userId, randomUUID(), { status: "tamamlandi" })).rejects.toThrow();
    expect(await readPlannerFactStreamSequence(db.sql, userId)).toBe(before);
  });

  it("a rollback (commit-time failure after the emit) leaves no fact and consumes no sequence on either stream", async () => {
    const { userId, program } = await importedLearner((u) => [day(u, "2026-08-01", 10, [{ sortOrder: 1 }])]);
    const factsBefore = await factsOf(userId);
    const factSeq = await readPlannerFactStreamSequence(db.sql, userId);
    const daySeq = await readPlannerStreamSequence(db.sql, userId);
    await withCommitTimeFailure(async () => {
      await expect(repo.setTaskStatus(userId, program[0].tasks[0].id, { status: "iptal", cancelNote: "w8p-fail-at-commit" })).rejects.toThrow(/w8p-fail-at-commit/);
      await expect(repo.appendTask(userId, "2026-08-01", { type: "tekrar", title: "w8p-fail-at-commit" })).rejects.toThrow(/w8p-fail-at-commit/);
    });
    expect(await factsOf(userId)).toEqual(factsBefore);
    expect(await readPlannerFactStreamSequence(db.sql, userId)).toBe(factSeq);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(daySeq);
    // the same write without the injected failure commits the row AND its fact together
    const ok = await factsBy(userId, () => repo.appendTask(userId, "2026-08-01", { type: "tekrar", title: "w8p-commits" }));
    expect(ok.map((f) => f.aggregateVersion)).toEqual([factSeq + 1]);
  });
});

describe("W8-P producer — declareRestDay (C19)", () => {
  it("emits the moved sources (devredildi, carryInput null), the children (carry_count 0, target unchanged), then the rest day — in T4 order", async () => {
    const { userId, program } = await importedLearner((u) => [
      day(u, "2026-08-01", 10, [
        { sortOrder: 2, type: "soru_cozumu", targetQuestions: 40, carryCount: 1 },
        { sortOrder: 1 },
        { sortOrder: 3, status: "tamamlandi" },
      ]),
      day(u, "2026-08-02", 11, [{ sortOrder: 1 }]),
    ]);
    const [rest, next] = program;
    const facts = await factsBy(userId, () => repo.declareRestDay(userId, rest.id));
    // 2 sources + 2 children + the rest day (the receiving day row is not written)
    expect(facts).toHaveLength(5);
    expect(facts.map((f) => f.payload.cause)).toEqual(Array(5).fill("rest_day"));
    const taskFacts = facts.filter(isTask);
    const sources = taskFacts.filter((f) => f.payload.programDayId === rest.id);
    const children = taskFacts.filter((f) => f.payload.programDayId === next.id);
    expect(sources.map((f) => f.payload.status)).toEqual(["devredildi", "devredildi"]);
    expect(sources.map((f) => f.payload.sortOrder)).toEqual([1, 2]);
    expect(children.map((f) => f.payload.carryCount)).toEqual([0, 0]);
    const soru = rest.tasks.find((t) => t.sortOrder === 2)!;
    const soruChild = children.find((c) => c.payload.carriedFromTaskId === soru.id)!;
    expect(soruChild.payload.targetQuestions).toBe(40);
    for (const f of taskFacts) {
      expect(f.payload.carryInput).toBeNull();
      expect(f.payload.reconcileInput).toBeNull();
    }
    expect(facts.slice(4).map((f) => f.type)).toEqual([DAY_TYPE]);
    expect((facts[4] as PlannerProgramDayStateChangedEvent).payload).toMatchObject({ programDayId: rest.id, isRestDay: true });
    await expectFactsMatchRows(facts);
  });

  it("a refused rest day (already declared) rolls back and emits nothing", async () => {
    const { userId, program } = await importedLearner((u) => [day(u, "2026-08-01", 10, [{ sortOrder: 1 }]), day(u, "2026-08-02", 11, [])]);
    await repo.declareRestDay(userId, program[0].id);
    const before = await readPlannerFactStreamSequence(db.sql, userId);
    await expect(repo.declareRestDay(userId, program[0].id)).rejects.toThrow();
    expect(await readPlannerFactStreamSequence(db.sql, userId)).toBe(before);
  });
});

describe("W8-P producer — carryOverPendingTasks / sealDay", () => {
  it("records the inputs decideTaskCarry used on each SOURCE fact; the child target is the remainder; a re-run emits nothing", async () => {
    const { userId, program } = await importedLearner((u) => [
      day(u, "2026-08-01", 10, [
        { sortOrder: 1, type: "soru_cozumu", targetQuestions: 40 },
        { sortOrder: 2 },
        { sortOrder: 3, type: "soru_cozumu", targetQuestions: 5 },
      ]),
      day(u, "2026-08-02", 11, []),
    ]);
    const [closing, next] = program;
    const soru = closing.tasks[0];
    const reached = closing.tasks[2];
    const progress = new InMemoryPlannerProgressProvider();
    progress.setTaskCount(soru.id, 15);
    progress.setTaskCount(reached.id, 5);

    let carried = 0;
    const facts = await factsBy(userId, async () => {
      carried = await repo.carryOverPendingTasks(userId, closing.date, progress);
    });
    expect(carried).toBe(2);
    // two sources (devredildi) on the closing day, then two children on the next day; no day row is written
    expect(facts).toHaveLength(4);
    expect(facts.every(isTask)).toBe(true);
    expect(facts.every((f) => f.payload.cause === "carryover")).toBe(true);
    const bySource = new Map(facts.filter(isTask).map((f) => [f.payload.taskId, f]));
    expect(bySource.get(soru.id)!.payload).toMatchObject({
      status: "devredildi",
      carryInput: { completedQuestions: 15, carryCountBefore: 0, targetQuestionsBefore: 40 },
      reconcileInput: null,
    });
    expect(bySource.get(closing.tasks[1].id)!.payload.carryInput).toEqual({ completedQuestions: 0, carryCountBefore: 0, targetQuestionsBefore: null });
    expect(bySource.has(reached.id), "a reached soru_cozumu task is not carried and not written").toBe(false);
    const children = facts.filter(isTask).filter((f) => f.payload.programDayId === next.id);
    expect(children).toHaveLength(2);
    for (const c of children) {
      expect(c.payload.carryInput).toBeNull();
      expect(c.payload.carryCount).toBe(1);
    }
    expect(children.find((c) => c.payload.carriedFromTaskId === soru.id)!.payload.targetQuestions).toBe(25);
    await expectFactsMatchRows(facts);

    expect(await factsBy(userId, async () => expect(await repo.carryOverPendingTasks(userId, closing.date, progress)).toBe(0))).toEqual([]);
  });

  it("sealDay emits ONE day fact (closedAt token); a second seal emits nothing; a post-seal status change emits (C7)", async () => {
    const { userId, program } = await importedLearner((u) => [day(u, "2026-08-01", 10, [{ sortOrder: 1 }])]);
    const sealed = await factsBy(userId, () => repo.sealDay(userId, "2026-08-01"));
    expect(sealed).toHaveLength(1);
    expect(sealed[0]).toMatchObject({ type: DAY_TYPE, payload: { programDayId: program[0].id, cause: "sealed" } });
    expect((sealed[0] as PlannerProgramDayStateChangedEvent).payload.closedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
    await expectFactsMatchRows(sealed);

    expect(await factsBy(userId, async () => expect(await repo.sealDay(userId, "2026-08-01")).toBe(false))).toEqual([]);

    const postSeal = await factsBy(userId, () => repo.setTaskStatus(userId, program[0].tasks[0].id, { status: "tamamlandi" }));
    expect(postSeal).toHaveLength(1);
    expect(postSeal[0]).toMatchObject({ type: TASK_TYPE, payload: { status: "tamamlandi", cause: "task_status_set" } });
    await expectFactsMatchRows(postSeal);
  });
});

describe("W8-P producer — reconcileTasks", () => {
  it("a reconcile fact carries the progressTotal it used, in both directions; an unchanged reconcile emits nothing", async () => {
    const { userId, program } = await importedLearner((u) => [
      day(u, "2026-08-01", 10, [{ sortOrder: 1, type: "soru_cozumu", targetQuestions: 20 }, { sortOrder: 2 }]),
    ]);
    const soru = program[0].tasks[0];
    const progress = new InMemoryPlannerProgressProvider();
    progress.setTaskCount(soru.id, 23);
    const up = await factsBy(userId, () => repo.reconcileTasks(userId, [soru.id, program[0].tasks[1].id], progress));
    expect(up).toHaveLength(1);
    expect(up[0].payload).toMatchObject({ taskId: soru.id, status: "tamamlandi", cause: "reconciled", reconcileInput: { progressTotal: 23 }, carryInput: null });
    await expectFactsMatchRows(up);

    expect(await factsBy(userId, () => repo.reconcileTasks(userId, [soru.id], progress))).toEqual([]);

    progress.setTaskCount(soru.id, 7);
    const down = await factsBy(userId, () => repo.reconcileTasks(userId, [soru.id], progress));
    expect(down).toHaveLength(1);
    expect(down[0].payload).toMatchObject({ status: "bekliyor", completedAt: null, reconcileInput: { progressTotal: 7 } });
    await expectFactsMatchRows(down);
  });
});

describe("W8-P producer — appendTask / importProgram", () => {
  it("an appended task emits ONE task fact; a dedupe hit emits nothing", async () => {
    const { userId } = await importedLearner((u) => [day(u, "2026-08-01", 10, [{ sortOrder: 1 }])]);
    const appended = await factsBy(userId, () =>
      repo.appendTask(userId, "2026-08-01", { type: "tekrar", title: "W8-P ek görev", dedupeByTitle: true }),
    );
    expect(appended).toHaveLength(1);
    expect(appended[0].payload).toMatchObject({ cause: "appended", sortOrder: 2, title: digest("W8-P ek görev") });
    await expectFactsMatchRows(appended);
    expect(await factsBy(userId, () => repo.appendTask(userId, "2026-08-01", { type: "tekrar", title: "W8-P ek görev", dedupeByTitle: true }))).toEqual([]);
  });

  it("an import with a sealed day emits every task fact before the day facts (the sealed day's fact sees all its tasks); a re-import emits nothing", async () => {
    const userId = randomUUID();
    const program = [
      day(userId, "2026-08-03", 12, [{ sortOrder: 2 }, { sortOrder: 1 }]),
      day(userId, "2026-08-01", 10, [{ sortOrder: 1 }, { sortOrder: 2, status: "iptal" }], { closedAt: "2026-08-01T21:00:00.000Z" }),
    ];
    const facts = await factsBy(userId, () => repo.importProgram(userId, program));
    expect(facts).toHaveLength(6);
    expect(facts.slice(0, 4).every(isTask)).toBe(true);
    expect(facts.slice(4).map((f) => (f as PlannerProgramDayStateChangedEvent).payload.dayDate)).toEqual(["2026-08-01", "2026-08-03"]);
    expect((facts[4] as PlannerProgramDayStateChangedEvent).payload.closedAt).toBe("2026-08-01T21:00:00.000000Z");
    expect(facts.every((f) => f.payload.cause === "imported")).toBe(true);
    await expectFactsMatchRows(facts);
    expect(JSON.stringify(facts)).not.toContain("w8p-day-note");

    expect(await factsBy(userId, async () => expect(await repo.importProgram(userId, program)).toEqual({ daysImported: 0, tasksImported: 0 }))).toEqual([]);
  });
});

describe("W8-P producer — one stream across writers", () => {
  it("a mixed sequence of writes leaves ONE gapless fact stream whose last fact per row equals the row's current state", async () => {
    const userId = await provisioned();
    const progress = new InMemoryPlannerProgressProvider();
    const d3 = (await repo.getProgramDay(userId, 3))!;
    const d4 = (await repo.getProgramDay(userId, 4))!;
    if (d3.tasks[0]) await repo.setTaskStatus(userId, d3.tasks[0].id, { status: "tamamlandi" });
    await repo.carryOverPendingTasks(userId, d3.date, progress);
    await repo.sealDay(userId, d3.date);
    await repo.declareRestDay(userId, d4.id);
    await repo.appendTask(userId, d4.date, { type: "tekrar", title: "W8-P karışık" });
    const facts = await factsOf(userId);
    const last = new Map<string, Fact>();
    for (const f of facts) last.set(isTask(f) ? `t:${f.payload.taskId}` : `d:${f.payload.programDayId}`, f);
    expect(facts.length).toBeGreaterThan(481);
    for (const f of last.values()) {
      if (isTask(f)) expect(f.payload.rowSha256).toBe((await oracleTask(f.payload.taskId)).rowSha256);
      else expect(f.payload.rowSha256).toBe((await oracleDay(f.payload.programDayId)).rowSha256);
    }

    // snapshot@W == replay(1..W): W8-B's baseline page (same snapshot, both positions) carries, for EVERY row of the
    // learner, exactly the rowSha256 of that row's last fact, and its fact position is the last fact version
    const baseline = createPlannerBaselineSource(db.sql);
    let learner: PlannerBaselineLearner | undefined;
    let after: string | undefined;
    for (let page = 0; page < 100 && !learner; page++) {
      const res = await baseline.getPlannerBaselinePage({ limit: 10, ...(after ? { afterUserId: after } : {}) });
      learner = res.learners.find((l) => l.userId === userId);
      if (res.nextAfterUserId === null) break;
      after = res.nextAfterUserId;
    }
    expect(learner, "the learner is on a baseline page").toBeDefined();
    expect(learner!.plannerFactStreamPosition).toBe(facts.length);
    expect(learner!.plannerStreamPosition).toBe(await readPlannerStreamSequence(db.sql, userId));
    const baselineSha = new Map<string, string>([
      ...learner!.tasks.map((t) => [`t:${t.taskId}`, t.rowSha256] as [string, string]),
      ...learner!.days.map((d) => [`d:${d.programDayId}`, d.rowSha256] as [string, string]),
    ]);
    expect(new Set(baselineSha.keys())).toEqual(new Set(last.keys()));
    for (const [key, f] of last) expect(f.payload.rowSha256, key).toBe(baselineSha.get(key));
  });

  it("a write stamps the caller's lineage on its facts; without one each write is its own root", async () => {
    const { userId, program } = await importedLearner((u) => [day(u, "2026-08-01", 10, [{ sortOrder: 1 }])]);
    const context = { correlationId: "w8p-corr-1", causationId: randomUUID(), traceparent: null, tracestate: null };
    const stamped = await factsBy(userId, () => repo.setTaskStatus(userId, program[0].tasks[0].id, { status: "tamamlandi" }, { eventContext: context }));
    expect(stamped[0]).toMatchObject({ correlationId: "w8p-corr-1", causationId: context.causationId, traceId: "w8p-corr-1" });
    const root = await factsBy(userId, () => repo.sealDay(userId, "2026-08-01"));
    expect(root[0].correlationId).not.toBe("w8p-corr-1");
    expect(root[0].causationId).toBeNull();
  });
});
