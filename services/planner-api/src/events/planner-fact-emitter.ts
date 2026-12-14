/**
 * @fileoverview The ONE same-transaction emission step of the two W8 Planner FACTS (W8-P; WAVE8_EXECUTION_BRIEF §2 T4,
 * T6, C19): `planner.task.state.changed` v1 and `planner.program-day.state.changed` v1.
 *
 * Every one of the eight legacy writers calls it inside its own transaction, AFTER its row writes and AFTER
 * `emitPlannerDayChanges` (so the lock order is always `planner_stream` → `planner_fact_stream`), with exactly the rows
 * its statements really wrote (collected from `RETURNING`; an `ON CONFLICT DO NOTHING` that inserted nothing
 * contributes nothing) and the decision inputs it really used. It
 *   1. takes the learner's fact-stream row lock (upsert-then-lock);
 *   2. reads the written rows back IN the transaction through W8-B's ONE T22 projection
 *      (`domain/planner-legacy-values.ts`, imported read-only), so a fact's row state equals B's baseline row for the
 *      same legacy row by construction;
 *   3. orders them (T4, binding for P, F, K): all task facts first, ascending by (the task's day `date` token,
 *      `sort_order`, `id`), then all day facts, ascending by (`date` token, `id`). A row written twice in one
 *      transaction yields ONE fact with its final state;
 *   4. allocates exactly one fact sequence per fact (gapless; nothing written → nothing allocated, no lock taken);
 *   5. materializes each fact (strictly validated, ≤ 8 192 B) and inserts it into `domain_outbox` in the SAME
 *      transaction.
 * Any failure throws, so the caller's transaction rolls the write, the allocation and every outbox row back together.
 *
 * Recorded inputs (T4): `carryInput` only on the source-task fact of a carry (`carryover`), `reconcileInput` only on a
 * `reconciled` task fact; both null otherwise, including every `rest_day` fact (C19). A writer passes them keyed by the
 * lower-cased task id; an input for a task the statement did not write is never emitted.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import {
  isPlannerFactCause,
  type PlannerFactCause,
  type PlannerProgramDayRowState,
  type PlannerProgramDayStateChangedEvent,
  type PlannerTaskCarryInput,
  type PlannerTaskReconcileInput,
  type PlannerTaskRowState,
  type PlannerTaskStateChangedEvent,
} from "@kpss/contracts";
import {
  plannerLegacyDateSql,
  plannerProgramDaySelectSql,
  plannerTaskSelectSql,
  programDayRowStateFromRow,
  taskRowStateFromRow,
  type PlannerLegacyProjectedRow,
} from "../domain/planner-legacy-values.js";
import type { PlannerEventContext } from "./event-write-context.js";
import { materializePlannerProgramDayStateChangedV1 } from "./materialize-planner-program-day-state-changed.js";
import { materializePlannerTaskStateChangedV1 } from "./materialize-planner-task-state-changed.js";
import { insertPlannerOutboxEvent } from "./planner-outbox-writer.js";
import { allocatePlannerFactStreamSequences, lockPlannerFactStream } from "./planner-fact-stream.js";

/** The `decideTaskCarry` inputs per carried source task, keyed by the lower-cased task id. */
export type PlannerCarryInputs = Map<string, PlannerTaskCarryInput>;
/** The reconcile input per reconciled task, keyed by the lower-cased task id. */
export type PlannerReconcileInputs = Map<string, PlannerTaskReconcileInput>;

export interface EmitPlannerFactsInput {
  userId: string;
  /** The legacy writer (one per writer call). */
  cause: PlannerFactCause;
  /** The `tasks` rows the write's statements really wrote (from `RETURNING`); duplicates collapse. */
  taskIds?: Iterable<string>;
  /** The `program_days` rows the write's statements really wrote (from `RETURNING`); duplicates collapse. */
  programDayIds?: Iterable<string>;
  /** `carryover` only: the inputs `decideTaskCarry` used per carried source. */
  carryInputs?: PlannerCarryInputs;
  /** `reconciled` only: the progress total the reconcile decision used per task. */
  reconcileInputs?: PlannerReconcileInputs;
  context: PlannerEventContext;
  /** Captured ONCE per write; defaults to now. */
  occurredAt?: string;
}

export type PlannerFactEvent = PlannerTaskStateChangedEvent | PlannerProgramDayStateChangedEvent;

/** One task row read back for its fact, with the `date` token of its program day (the T4 ordering key). */
export interface PlannerTaskFactRow {
  readonly state: PlannerTaskRowState;
  readonly dayDate: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function distinctIds(ids: Iterable<string> | undefined, what: string): string[] {
  const out = [...new Set([...(ids ?? [])].map((id) => String(id).toLowerCase()))];
  for (const id of out) {
    if (!UUID_RE.test(id)) throw new Error(`emitPlannerFacts: a written ${what} id is not a uuid`);
  }
  return out.sort();
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A uuid array literal for an already-validated, lower-cased id list. The ids are inlined (never caller text: each one
 * passed {@link UUID_RE}) because the statement text is composed from W8-B's select lists and must run unchanged on
 * every engine the planner suites use.
 */
function uuidArraySql(ids: readonly string[]): string {
  for (const id of ids) {
    if (!UUID_RE.test(id)) throw new Error("emitPlannerFacts: refusing a non-uuid id in a statement");
  }
  return `ARRAY[${ids.map((id) => `'${id}'`).join(", ")}]::uuid[]`;
}

/**
 * Read the written rows back IN the transaction through W8-B's ONE T22 projection (`plannerTaskSelectSql`,
 * `plannerProgramDaySelectSql`, `*RowStateFromRow`). Task rows also carry their program day's `date` token (T4 order).
 */
async function readPlannerFactRows(
  tx: postgres.TransactionSql,
  userId: string,
  taskIds: readonly string[],
  dayIds: readonly string[],
): Promise<{ tasks: PlannerTaskFactRow[]; days: PlannerProgramDayRowState[] }> {
  const learner = uuidArraySql([userId]);
  let tasks: PlannerTaskFactRow[] = [];
  if (taskIds.length > 0) {
    const rows = (await tx.unsafe(
      `SELECT ${plannerTaskSelectSql("t")}, ${plannerLegacyDateSql("d.date")} AS w8p_day_date ` +
        `FROM tasks t JOIN program_days d ON d.id = t.program_day_id AND d.user_id = t.user_id ` +
        `WHERE t.user_id = (${learner})[1] AND t.id = ANY(${uuidArraySql(taskIds)})`,
    )) as unknown as PlannerLegacyProjectedRow[];
    tasks = rows.map((r) => {
      const dayDate = r.w8p_day_date;
      if (typeof dayDate !== "string") throw new Error("emitPlannerFacts: a written task's program day has no date token");
      return { state: taskRowStateFromRow(r), dayDate };
    });
  }
  let days: PlannerProgramDayRowState[] = [];
  if (dayIds.length > 0) {
    const rows = (await tx.unsafe(
      `SELECT ${plannerProgramDaySelectSql("d")} FROM program_days d ` +
        `WHERE d.user_id = (${learner})[1] AND d.id = ANY(${uuidArraySql(dayIds)})`,
    )) as unknown as PlannerLegacyProjectedRow[];
    days = rows.map((r) => programDayRowStateFromRow(r));
  }
  for (const t of tasks) {
    if (t.state.userId !== userId) throw new Error("emitPlannerFacts: a written task belongs to another learner");
  }
  for (const d of days) {
    if (d.userId !== userId) throw new Error("emitPlannerFacts: a written day belongs to another learner");
  }
  return { tasks, days };
}

/** T4 order of the task facts: (day `date` token, `sort_order`, `id`). */
export function comparePlannerTaskFactRows(a: PlannerTaskFactRow, b: PlannerTaskFactRow): number {
  return compareText(a.dayDate, b.dayDate) || a.state.sortOrder - b.state.sortOrder || compareText(a.state.taskId, b.state.taskId);
}

/** T4 order of the day facts: (`date` token, `id`). */
export function comparePlannerProgramDayRows(a: PlannerProgramDayRowState, b: PlannerProgramDayRowState): number {
  return compareText(a.dayDate, b.dayDate) || compareText(a.programDayId, b.programDayId);
}

/**
 * Emit one Planner fact per row the write really wrote, in the caller's transaction (T4 order, gapless fact-stream
 * sequences). Returns the emitted facts in stream order; an empty input returns `[]` and touches nothing.
 */
export async function emitPlannerFacts(tx: postgres.TransactionSql, input: EmitPlannerFactsInput): Promise<PlannerFactEvent[]> {
  if (!isPlannerFactCause(input.cause)) throw new Error("emitPlannerFacts: unknown cause");
  const taskIds = distinctIds(input.taskIds, "task");
  const dayIds = distinctIds(input.programDayIds, "program day");
  if (taskIds.length === 0 && dayIds.length === 0) return [];
  if (input.carryInputs !== undefined && input.carryInputs.size > 0 && input.cause !== "carryover") {
    throw new Error("emitPlannerFacts: only a carryover write records carry inputs");
  }
  if (input.reconcileInputs !== undefined && input.reconcileInputs.size > 0 && input.cause !== "reconciled") {
    throw new Error("emitPlannerFacts: only a reconcile write records reconcile inputs");
  }

  const userId = input.userId.toLowerCase();
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  // T4 lock order: the caller already ran emitPlannerDayChanges (planner_stream); the fact stream is locked LAST.
  await lockPlannerFactStream(tx, userId);

  const { tasks, days } = await readPlannerFactRows(tx, userId, taskIds, dayIds);
  if (tasks.length !== taskIds.length || days.length !== dayIds.length) {
    throw new Error(
      `emitPlannerFacts: ${taskIds.length - tasks.length} written task(s) / ${dayIds.length - days.length} written day(s) not found for the learner — refusing to emit`,
    );
  }
  const orderedTasks = [...tasks].sort(comparePlannerTaskFactRows);
  const orderedDays = [...days].sort(comparePlannerProgramDayRows);
  const sequences = await allocatePlannerFactStreamSequences(tx, userId, orderedTasks.length + orderedDays.length);

  const events: PlannerFactEvent[] = [];
  let next = sequences.first;
  for (const row of orderedTasks) {
    const id = row.state.taskId.toLowerCase();
    const carryInput = input.cause === "carryover" ? (input.carryInputs?.get(id) ?? null) : null;
    const reconcileInput = input.cause === "reconciled" ? (input.reconcileInputs?.get(id) ?? null) : null;
    if (input.cause === "reconciled" && reconcileInput === null) {
      throw new Error(`emitPlannerFacts: reconciled task ${id} has no recorded reconcile input`);
    }
    const event = materializePlannerTaskStateChangedV1(
      { streamSequence: next++, eventId: randomUUID(), occurredAt, cause: input.cause, carryInput, reconcileInput },
      row.state,
      input.context,
    );
    await insertPlannerOutboxEvent(tx, event);
    events.push(event);
  }
  for (const state of orderedDays) {
    const event = materializePlannerProgramDayStateChangedV1(
      { streamSequence: next++, eventId: randomUUID(), occurredAt, cause: input.cause },
      state,
      input.context,
    );
    await insertPlannerOutboxEvent(tx, event);
    events.push(event);
  }
  if (next - 1 !== sequences.last) throw new Error("emitPlannerFacts: allocated sequences and emitted facts disagree");
  return events;
}
