/**
 * @fileoverview The ONE row → `PlannerDayState` mapping of the W4-L Planner
 * projection source (docs/architecture/W4L_PLANNER_SOURCE.md §2.1). Shared by the
 * `planner.day.changed` materializer and the `planner.getDaySnapshot` query so an
 * event payload and a snapshot day can never drift apart.
 *
 * Only the declared contract field set is ever selected / copied: no free text
 * beyond `title` (never `note`, `edit_note`, `cancel_note`), no timestamps. A
 * stored title longer than the contract bound is truncated on the wire (W4-L D5); legacy rows the contract cannot
 * represent degrade instead of blocking the learner (W4-L D8: empty title -> placeholder, over-long catalog key -> null,
 * a legacy day with more than 100 tasks -> its first 100 tasks in contract order).
 * `closed` = `closed_at IS NOT NULL`, `carried` = `carried_from_task_id IS NOT NULL`.
 * Tasks are ordered by `sortOrder`, then `taskId` (a producer guarantee the schema
 * cannot express).
 */

import type postgres from "postgres";
import {
  PLANNER_DAY_MAX_TASKS,
  PLANNER_TASK_CATALOG_KEY_MAX_LENGTH,
  PLANNER_TASK_TITLE_MAX_LENGTH,
  type PlannerDayState,
  type PlannerPhase,
  type PlannerTaskState,
  type PlannerTaskStatus,
  type PlannerTaskType,
} from "@kpss/contracts";

/** A SQL client or an in-flight transaction handle. */
export type DayStateExecutor = postgres.Sql | postgres.TransactionSql;

export interface PlannerDayStateRow {
  id: string;
  user_id: string;
  date: string;
  day_number: number;
  phase: string;
  is_buffer: boolean;
  is_rest_day: boolean;
  is_exam_day: boolean;
  closed: boolean;
}

export interface PlannerTaskStateRow {
  id: string;
  program_day_id: string;
  type: string;
  status: string;
  title: string;
  subject_key: string | null;
  topic_key: string | null;
  target_questions: number | null;
  carried: boolean;
  sort_order: number;
}

function compareTasks(a: PlannerTaskState, b: PlannerTaskState): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.taskId < b.taskId ? -1 : a.taskId > b.taskId ? 1 : 0;
}

/** W4-L D8 — the wire title of a legacy task stored with an empty title (the read model only displays it). */
export const PLANNER_UNTITLED_TASK_WIRE_TITLE = "(adsız görev)";

/**
 * W4-L D5 / D8 (docs/architecture/W4L_PLANNER_SOURCE.md §6.1–§6.2) — existing data never blocks a learner. A title
 * stored before the contract existed may be longer than the contract's 200 code points: the WIRE value (event payload
 * and snapshot day alike) is its first 200 code points. Iterating with `Array.from` walks code points, so a surrogate
 * pair is never split. A legacy EMPTY title (the database accepts it; no entry point does any more) becomes the
 * placeholder. The owner's row is never touched (the read model only displays the title).
 */
export function plannerWireTaskTitle(storedTitle: string): string {
  if (typeof storedTitle !== "string" || storedTitle.length === 0) return PLANNER_UNTITLED_TASK_WIRE_TITLE;
  if (storedTitle.length <= PLANNER_TASK_TITLE_MAX_LENGTH) return storedTitle; // fewer UTF-16 units than the bound
  const codePoints = Array.from(storedTitle);
  return codePoints.length <= PLANNER_TASK_TITLE_MAX_LENGTH ? storedTitle : codePoints.slice(0, PLANNER_TASK_TITLE_MAX_LENGTH).join("");
}

/** W4-L D8 — a legacy catalog key wider than the contract's 128 code points carries no usable identity: null. */
export function plannerWireCatalogKey(storedKey: string | null | undefined): string | null {
  if (storedKey === null || storedKey === undefined) return null;
  return Array.from(storedKey).length <= PLANNER_TASK_CATALOG_KEY_MAX_LENGTH ? storedKey : null;
}

export function plannerTaskStateFromRow(row: PlannerTaskStateRow): PlannerTaskState {
  const taskId = String(row.id).toLowerCase();
  return {
    taskId,
    type: row.type as PlannerTaskType,
    status: row.status as PlannerTaskStatus,
    title: plannerWireTaskTitle(row.title),
    subjectKey: plannerWireCatalogKey(row.subject_key),
    topicKey: plannerWireCatalogKey(row.topic_key),
    targetQuestions: row.target_questions === null || row.target_questions === undefined ? null : Number(row.target_questions),
    carried: Boolean(row.carried),
    sortOrder: Number(row.sort_order),
  };
}

/** Build the complete day state from its row and ALL of its task rows (any order — sorted here). */
export function plannerDayStateFromRows(day: PlannerDayStateRow, tasks: readonly PlannerTaskStateRow[]): PlannerDayState {
  return {
    userId: String(day.user_id).toLowerCase(),
    programDayId: String(day.id).toLowerCase(),
    date: day.date,
    dayNumber: Number(day.day_number),
    phase: day.phase as PlannerPhase,
    isBuffer: Boolean(day.is_buffer),
    isRestDay: Boolean(day.is_rest_day),
    isExamDay: Boolean(day.is_exam_day),
    closed: Boolean(day.closed),
    // W4-L D8 — a legacy day holding more than the contract's 100 tasks (no entry point allows it any more) carries
    // its first 100 tasks in contract order rather than blocking every write to that day.
    tasks: tasks.map(plannerTaskStateFromRow).sort(compareTasks).slice(0, PLANNER_DAY_MAX_TASKS),
  };
}

/** Read the learner's day rows for `programDayIds` (unordered). */
export async function readPlannerDayRowsByIds(
  sql: DayStateExecutor,
  userId: string,
  programDayIds: readonly string[],
): Promise<PlannerDayStateRow[]> {
  if (programDayIds.length === 0) return [];
  return sql<PlannerDayStateRow[]>`
    SELECT id, user_id, date::text AS date, day_number, phase, is_buffer, is_rest_day, is_exam_day,
           (closed_at IS NOT NULL) AS closed
    FROM program_days
    WHERE user_id = ${userId}::uuid AND id = ANY(${[...programDayIds]}::uuid[])
  `;
}

/** Read every task row of the learner's `programDayIds`, grouped by program day id (lower-case). */
export async function readPlannerTaskRowsByDay(
  sql: DayStateExecutor,
  userId: string,
  programDayIds: readonly string[],
): Promise<Map<string, PlannerTaskStateRow[]>> {
  const byDay = new Map<string, PlannerTaskStateRow[]>();
  if (programDayIds.length === 0) return byDay;
  const rows = await sql<PlannerTaskStateRow[]>`
    SELECT id, program_day_id, type, status, title, subject_key, topic_key, target_questions,
           (carried_from_task_id IS NOT NULL) AS carried, sort_order
    FROM tasks
    WHERE user_id = ${userId}::uuid AND program_day_id = ANY(${[...programDayIds]}::uuid[])
    ORDER BY program_day_id, sort_order, id
  `;
  for (const row of rows) {
    const key = String(row.program_day_id).toLowerCase();
    const list = byDay.get(key) ?? [];
    list.push(row);
    byDay.set(key, list);
  }
  return byDay;
}
