/**
 * @fileoverview W8-B — the ONE T22 projection of the two Planner business tables (`program_days`, `tasks`;
 * WAVE8_EXECUTION_BRIEF §2 T2, T4, T6, T19, T22).
 *
 * Both planner-api readers of legacy rows for Wave 8 use exactly this file, so they cannot diverge:
 *  - the baseline route `planner.get-planner-baseline` v1 (W8-B: `adapters/planner-baseline-source.ts`), which returns
 *    every row RAW (free text raw PLUS its digest) with its `rowSha256`;
 *  - the two producer facts (W8-P: `events/materialize-planner-*-state-changed.ts`, importing this file read-only), which
 *    carry free text only as digests. A fact's row state and B's baseline row of the same legacy row are built by the
 *    SAME functions below ({@link programDayRowState}, {@link taskRowState}), so `snapshot@W == replay(1..W)` holds
 *    row by row and both carry the same `rowSha256`.
 *
 * T22 rules, applied here and nowhere else:
 *  (a) `phase` / `type` / `status` (VARCHAR(32)) are open strings of 0–32 code points carrying the RAW value, the empty
 *      string and unknown codes included (no placeholder, no closed set); `subject_key` is the raw key of at most 128
 *      code points or NULL; `topic_key` is inline when it has at most 128 code points, else NULL plus its digest
 *      (`topicKeyOversize`, the T2 / T19 form — the raw oversize key never leaves planner-api);
 *  (b) SMALLINT columns (`day_number`, `target_questions`, `carry_count`, `sort_order`) keep the full −32 768..32 767
 *      range: no CHECK is assumed (a pre-CHECK table or an import can hold `day_number = 83` or a negative count);
 *  (c) DATE / TIMESTAMPTZ columns are computed IN SQL as fixed-width text (`to_char`, independent of `DateStyle` and of
 *      the session time zone); TIMESTAMPTZ at MICROSECOND precision in UTC. A value with no ISO form (BC, a year above
 *      9999, ±infinity) becomes the literal token `"UNREPRESENTABLE"`. NULL stays NULL;
 *  (d) free text (`note`, `edit_note`, `title`, `cancel_note`) is RAW in the baseline and a T19 `TextDigest`
 *      (`{sha256, length}` over the UTF-8 bytes) in the row state;
 *  (e) `rowSha256` = lowercase hex SHA-256 of the UTF-8 bytes of the canonical JSON (`events/canonical-json.ts`) of the
 *      row state (W8-C `planner.row-digest` v1; the shared golden is checked in `planner-legacy-values.test.ts`).
 * A value outside these domains (a driver returning something the column cannot hold, or a `subject_key` longer than
 * 128 code points, which the contract cannot carry) fails closed with {@link PlannerLegacyValueError}: nothing is
 * clamped, truncated, dropped or invented.
 *
 * The neutral types are W8-C's (`@kpss/contracts` `planner-baseline-snapshot`, `planner-row-digest`); nothing here
 * redefines a contract shape. No preparation key exists in this file.
 */

import { createHash } from "node:crypto";
import {
  LEARNING_UNREPRESENTABLE,
  PLANNER_BASELINE_MAX_LIMIT,
  PLANNER_BASELINE_MIN_LIMIT,
  PLANNER_LEGACY_CODE_MAX_LENGTH,
  PLANNER_TOPIC_KEY_MAX_LENGTH,
  type GetPlannerBaselineRequest,
  type GetPlannerBaselineResponse,
  type PlannerBaselineLearner,
  type PlannerBaselineProgramDay,
  type PlannerBaselineTask,
  type PlannerProgramDayRowState,
  type PlannerTaskRowState,
  type TextDigest,
} from "@kpss/contracts";
import { canonicalJsonStringify } from "../events/canonical-json.js";

// ---------------------------------------------------------------------------------------------------------------------
// Legacy value domains (T22)
// ---------------------------------------------------------------------------------------------------------------------

/** The token for a DATE / TIMESTAMPTZ value with no ISO-8601 form (BC, year > 9999, ±infinity). */
export const PLANNER_LEGACY_UNREPRESENTABLE: typeof LEARNING_UNREPRESENTABLE = LEARNING_UNREPRESENTABLE;

export const PLANNER_LEGACY_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Fixed-width UTC ISO-8601 with MICROSECONDS (the full TIMESTAMPTZ precision). */
export const PLANNER_LEGACY_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export const PLANNER_LEGACY_SMALLINT_MIN = -32768;
export const PLANNER_LEGACY_SMALLINT_MAX = 32767;
/** The longest `subject_key` the contract carries (`LegacyKey128`). */
export const PLANNER_SUBJECT_KEY_MAX_LENGTH = 128;

export { PLANNER_BASELINE_MAX_LIMIT, PLANNER_BASELINE_MIN_LIMIT };

/** A legacy row value outside the column's domain: a driver / schema bug or an uncarriable value. Fails the read. */
export class PlannerLegacyValueError extends Error {
  readonly code = "PLANNER_LEGACY_VALUE_OUT_OF_DOMAIN";
  constructor(field: string, detail: string) {
    super(`planner legacy value out of domain: ${field} (${detail})`);
    this.name = "PlannerLegacyValueError";
  }
}

/** Unicode code points (PostgreSQL `char_length` on a UTF-8 database). */
export const plannerCodePointLength = (s: string): number => [...s].length;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function legacyUuid(field: string, value: unknown): string {
  if (typeof value === "string" && UUID_RE.test(value)) return value;
  throw new PlannerLegacyValueError(field, `not a lowercase uuid text: ${String(value)}`);
}

function legacyUuidOrNull(field: string, value: unknown): string | null {
  return value === null || value === undefined ? null : legacyUuid(field, value);
}

function legacyBoolean(field: string, value: unknown): boolean {
  if (typeof value === "boolean") return value;
  throw new PlannerLegacyValueError(field, `not a boolean: ${String(value)}`);
}

function legacyText(field: string, value: unknown): string {
  if (typeof value === "string") return value;
  throw new PlannerLegacyValueError(field, `not a text value: ${value === null ? "null" : typeof value}`);
}

function legacyTextOrNull(field: string, value: unknown): string | null {
  return value === null || value === undefined ? null : legacyText(field, value);
}

/** VARCHAR(32) code column (`phase`, `type`, `status`): the raw value, 0–32 code points, empty allowed (T22 a). */
function legacyCode32(field: string, value: unknown): string {
  const s = legacyText(field, value);
  if (plannerCodePointLength(s) > PLANNER_LEGACY_CODE_MAX_LENGTH) {
    throw new PlannerLegacyValueError(field, `more than ${PLANNER_LEGACY_CODE_MAX_LENGTH} code points`);
  }
  return s;
}

/** `subject_key`: the raw key of 0–128 code points, or NULL (T22 a). */
function legacySubjectKeyOrNull(field: string, value: unknown): string | null {
  const s = legacyTextOrNull(field, value);
  if (s !== null && plannerCodePointLength(s) > PLANNER_SUBJECT_KEY_MAX_LENGTH) {
    throw new PlannerLegacyValueError(field, `more than ${PLANNER_SUBJECT_KEY_MAX_LENGTH} code points (not carriable)`);
  }
  return s;
}

/** SMALLINT column: an integer in −32 768..32 767, exact (T22 b). */
function legacySmallint(field: string, value: unknown): number {
  const n = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < PLANNER_LEGACY_SMALLINT_MIN || n > PLANNER_LEGACY_SMALLINT_MAX) {
    throw new PlannerLegacyValueError(field, `not a SMALLINT: ${String(value)}`);
  }
  return n;
}

function legacySmallintOrNull(field: string, value: unknown): number | null {
  return value === null || value === undefined ? null : legacySmallint(field, value);
}

/** A DATE column already projected by {@link plannerLegacyDateSql}. */
function legacyDate(field: string, value: unknown): string {
  if (typeof value === "string" && (value === PLANNER_LEGACY_UNREPRESENTABLE || PLANNER_LEGACY_DATE_RE.test(value))) return value;
  throw new PlannerLegacyValueError(field, `not a projected legacy date: ${String(value)}`);
}

/** A TIMESTAMPTZ column already projected by {@link plannerLegacyTimestampSql}. */
function legacyTimestamp(field: string, value: unknown): string {
  if (typeof value === "string" && (value === PLANNER_LEGACY_UNREPRESENTABLE || PLANNER_LEGACY_TIMESTAMP_RE.test(value))) return value;
  throw new PlannerLegacyValueError(field, `not a projected legacy timestamp: ${String(value)}`);
}

function legacyTimestampOrNull(field: string, value: unknown): string | null {
  return value === null || value === undefined ? null : legacyTimestamp(field, value);
}

// ---------------------------------------------------------------------------------------------------------------------
// Digests (T19, T6)
// ---------------------------------------------------------------------------------------------------------------------

/** T19 `TextDigest` of one legacy free-text value: SHA-256 and byte count of its UTF-8 bytes. */
export function plannerTextDigest(text: string): TextDigest {
  const bytes = Buffer.from(text, "utf8");
  return { sha256: createHash("sha256").update(bytes).digest("hex"), length: bytes.length };
}

export function plannerTextDigestOrNull(text: string | null): TextDigest | null {
  return text === null ? null : plannerTextDigest(text);
}

/** The T2 / T19 form of a raw `tasks.topic_key`: SQL NULL → both null; ≤ 128 code points → inline; longer → digest. */
export function plannerTopicKeyColumns(raw: string | null): { topicKey: string | null; topicKeyOversize: TextDigest | null } {
  if (raw === null) return { topicKey: null, topicKeyOversize: null };
  if (plannerCodePointLength(raw) <= PLANNER_TOPIC_KEY_MAX_LENGTH) return { topicKey: raw, topicKeyOversize: null };
  return { topicKey: null, topicKeyOversize: plannerTextDigest(raw) };
}

/** `rowSha256` of a row state (T6): SHA-256 of the UTF-8 bytes of its canonical JSON. */
export function plannerRowSha256(state: PlannerProgramDayRowState | PlannerTaskRowState): string {
  return createHash("sha256").update(Buffer.from(canonicalJsonStringify(state), "utf8")).digest("hex");
}

// ---------------------------------------------------------------------------------------------------------------------
// SQL projection text (T22 c) — the only place the date / timestamp renderings of these tables are written
// ---------------------------------------------------------------------------------------------------------------------

function identifier(column: string): string {
  if (!/^([a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*$/.test(column)) throw new Error(`planner-legacy-values: unsafe column reference "${column}"`);
  return column;
}

/** A DATE column as fixed-width text, `UNREPRESENTABLE` outside 0001-01-01..9999-12-31 (BC, 5-digit year, ±infinity). */
export function plannerLegacyDateSql(column: string): string {
  const c = identifier(column);
  return `CASE WHEN ${c} IS NULL THEN NULL WHEN ${c} BETWEEN DATE '0001-01-01' AND DATE '9999-12-31' THEN to_char(${c}, 'YYYY-MM-DD') ELSE '${PLANNER_LEGACY_UNREPRESENTABLE}' END`;
}

/** A TIMESTAMPTZ column as fixed-width UTC text with microseconds, `UNREPRESENTABLE` outside the ISO range, NULL kept. */
export function plannerLegacyTimestampSql(column: string): string {
  const c = identifier(column);
  const utc = `(${c} AT TIME ZONE 'UTC')`;
  return (
    `CASE WHEN ${c} IS NULL THEN NULL ` +
    `WHEN ${utc} BETWEEN TIMESTAMP '0001-01-01 00:00:00' AND TIMESTAMP '9999-12-31 23:59:59.999999' ` +
    `THEN to_char(${utc}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ELSE '${PLANNER_LEGACY_UNREPRESENTABLE}' END`
  );
}

const q = (alias: string, column: string): string => (alias ? `${alias}.${column}` : column);

/**
 * Select list of one `program_days` row (alias e.g. `d`, or "" for none). Usable in a SELECT and in a `RETURNING`
 * clause. Output columns: `id, user_id, day_date, day_number, phase, is_buffer, is_exam_day, is_rest_day, note,
 * edit_note, edited_at, closed_at, created_at, updated_at` — read back by {@link toPlannerBaselineProgramDay}.
 */
export function plannerProgramDaySelectSql(alias = ""): string {
  const c = (col: string) => q(alias, col);
  return [
    `${c("id")}::text AS id`,
    `${c("user_id")}::text AS user_id`,
    `${plannerLegacyDateSql(c("date"))} AS day_date`,
    `${c("day_number")}::int AS day_number`,
    `${c("phase")}::text AS phase`,
    `${c("is_buffer")} AS is_buffer`,
    `${c("is_exam_day")} AS is_exam_day`,
    `${c("is_rest_day")} AS is_rest_day`,
    `${c("note")} AS note`,
    `${c("edit_note")} AS edit_note`,
    `${plannerLegacyTimestampSql(c("edited_at"))} AS edited_at`,
    `${plannerLegacyTimestampSql(c("closed_at"))} AS closed_at`,
    `${plannerLegacyTimestampSql(c("created_at"))} AS created_at`,
    `${plannerLegacyTimestampSql(c("updated_at"))} AS updated_at`,
  ].join(", ");
}

/**
 * Select list of one `tasks` row (alias e.g. `t`, or "" for none). Usable in a SELECT and in a `RETURNING` clause.
 * Output columns: `id, user_id, program_day_id, subject_key, topic_key, type, title, target_questions, status,
 * carried_from_task_id, carry_count, sort_order, completed_at, cancel_note, created_at, updated_at` — read back by
 * {@link toPlannerBaselineTask} (the raw topic key is reduced to its T2 / T19 form there, in TS).
 */
export function plannerTaskSelectSql(alias = ""): string {
  const c = (col: string) => q(alias, col);
  return [
    `${c("id")}::text AS id`,
    `${c("user_id")}::text AS user_id`,
    `${c("program_day_id")}::text AS program_day_id`,
    `${c("subject_key")} AS subject_key`,
    `${c("topic_key")} AS topic_key`,
    `${c("type")}::text AS type`,
    `${c("title")} AS title`,
    `${c("target_questions")}::int AS target_questions`,
    `${c("status")}::text AS status`,
    `${c("carried_from_task_id")}::text AS carried_from_task_id`,
    `${c("carry_count")}::int AS carry_count`,
    `${c("sort_order")}::int AS sort_order`,
    `${plannerLegacyTimestampSql(c("completed_at"))} AS completed_at`,
    `${c("cancel_note")} AS cancel_note`,
    `${plannerLegacyTimestampSql(c("created_at"))} AS created_at`,
    `${plannerLegacyTimestampSql(c("updated_at"))} AS updated_at`,
  ].join(", ");
}

/** One row as the select lists above return it. */
export type PlannerLegacyProjectedRow = Record<string, unknown>;

// ---------------------------------------------------------------------------------------------------------------------
// Row states (the fact form) and baseline rows (the raw form), built from ONE projected row
// ---------------------------------------------------------------------------------------------------------------------

/** The canonical row state of a baseline day row (= the row state a `planner.program-day.state.changed` fact carries). */
export function programDayRowState(userId: string, day: PlannerBaselineProgramDay): PlannerProgramDayRowState {
  return {
    userId,
    programDayId: day.programDayId,
    dayDate: day.dayDate,
    dayNumber: day.dayNumber,
    phase: day.phase,
    isBuffer: day.isBuffer,
    isExamDay: day.isExamDay,
    isRestDay: day.isRestDay,
    note: day.noteDigest,
    editNote: day.editNoteDigest,
    editedAt: day.editedAt,
    closedAt: day.closedAt,
    createdAt: day.createdAt,
    updatedAt: day.updatedAt,
  };
}

/** The canonical row state of a baseline task row (= the row state a `planner.task.state.changed` fact carries). */
export function taskRowState(userId: string, task: PlannerBaselineTask): PlannerTaskRowState {
  return {
    userId,
    taskId: task.taskId,
    programDayId: task.programDayId,
    subjectKey: task.subjectKey,
    topicKey: task.topicKey,
    topicKeyOversize: task.topicKeyOversize,
    type: task.type,
    title: task.titleDigest,
    targetQuestions: task.targetQuestions,
    status: task.status,
    carriedFromTaskId: task.carriedFromTaskId,
    carryCount: task.carryCount,
    sortOrder: task.sortOrder,
    completedAt: task.completedAt,
    cancelNote: task.cancelNoteDigest,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

/** The learner of a projected row (its `user_id`). */
export function plannerRowUserId(table: "program_days" | "tasks", r: PlannerLegacyProjectedRow): string {
  return legacyUuid(`${table}.user_id`, r.user_id);
}

/** A projected `program_days` row ({@link plannerProgramDaySelectSql}) as its baseline row (raw text + digests + digest). */
export function toPlannerBaselineProgramDay(r: PlannerLegacyProjectedRow): PlannerBaselineProgramDay {
  const userId = plannerRowUserId("program_days", r);
  const note = legacyTextOrNull("program_days.note", r.note);
  const editNote = legacyTextOrNull("program_days.edit_note", r.edit_note);
  const day: Omit<PlannerBaselineProgramDay, "rowSha256"> = {
    programDayId: legacyUuid("program_days.id", r.id),
    dayDate: legacyDate("program_days.date", r.day_date),
    dayNumber: legacySmallint("program_days.day_number", r.day_number),
    phase: legacyCode32("program_days.phase", r.phase),
    isBuffer: legacyBoolean("program_days.is_buffer", r.is_buffer),
    isExamDay: legacyBoolean("program_days.is_exam_day", r.is_exam_day),
    isRestDay: legacyBoolean("program_days.is_rest_day", r.is_rest_day),
    note,
    noteDigest: plannerTextDigestOrNull(note),
    editNote,
    editNoteDigest: plannerTextDigestOrNull(editNote),
    editedAt: legacyTimestampOrNull("program_days.edited_at", r.edited_at),
    closedAt: legacyTimestampOrNull("program_days.closed_at", r.closed_at),
    createdAt: legacyTimestamp("program_days.created_at", r.created_at),
    updatedAt: legacyTimestamp("program_days.updated_at", r.updated_at),
  };
  const rowSha256 = plannerRowSha256(programDayRowState(userId, { ...day, rowSha256: "" }));
  return { ...day, rowSha256 };
}

/** A projected `tasks` row ({@link plannerTaskSelectSql}) as its baseline row (raw text + digests + digest). */
export function toPlannerBaselineTask(r: PlannerLegacyProjectedRow): PlannerBaselineTask {
  const userId = plannerRowUserId("tasks", r);
  const title = legacyText("tasks.title", r.title);
  const cancelNote = legacyTextOrNull("tasks.cancel_note", r.cancel_note);
  const task: Omit<PlannerBaselineTask, "rowSha256"> = {
    taskId: legacyUuid("tasks.id", r.id),
    programDayId: legacyUuid("tasks.program_day_id", r.program_day_id),
    subjectKey: legacySubjectKeyOrNull("tasks.subject_key", r.subject_key),
    ...plannerTopicKeyColumns(legacyTextOrNull("tasks.topic_key", r.topic_key)),
    type: legacyCode32("tasks.type", r.type),
    title,
    titleDigest: plannerTextDigest(title),
    targetQuestions: legacySmallintOrNull("tasks.target_questions", r.target_questions),
    status: legacyCode32("tasks.status", r.status),
    carriedFromTaskId: legacyUuidOrNull("tasks.carried_from_task_id", r.carried_from_task_id),
    carryCount: legacySmallint("tasks.carry_count", r.carry_count),
    sortOrder: legacySmallint("tasks.sort_order", r.sort_order),
    completedAt: legacyTimestampOrNull("tasks.completed_at", r.completed_at),
    cancelNote,
    cancelNoteDigest: plannerTextDigestOrNull(cancelNote),
    createdAt: legacyTimestamp("tasks.created_at", r.created_at),
    updatedAt: legacyTimestamp("tasks.updated_at", r.updated_at),
  };
  const rowSha256 = plannerRowSha256(taskRowState(userId, { ...task, rowSha256: "" }));
  return { ...task, rowSha256 };
}

/** The fact row state (digest form) of one projected `program_days` row — what W8-P materializes. */
export function programDayRowStateFromRow(r: PlannerLegacyProjectedRow): PlannerProgramDayRowState {
  return programDayRowState(plannerRowUserId("program_days", r), toPlannerBaselineProgramDay(r));
}

/** The fact row state (digest form) of one projected `tasks` row — what W8-P materializes. */
export function taskRowStateFromRow(r: PlannerLegacyProjectedRow): PlannerTaskRowState {
  return taskRowState(plannerRowUserId("tasks", r), toPlannerBaselineTask(r));
}

// ---------------------------------------------------------------------------------------------------------------------
// The baseline capability (`planner.get-planner-baseline` v1)
// ---------------------------------------------------------------------------------------------------------------------

export type PlannerBaselineRequest = GetPlannerBaselineRequest;
export type PlannerBaselinePage = GetPlannerBaselineResponse;
export type { PlannerBaselineLearner, PlannerBaselineProgramDay, PlannerBaselineTask };

/**
 * The baseline capability (PostgreSQL only): one `REPEATABLE READ READ ONLY` transaction per page, ascending uuid keyset,
 * every `program_days` / `tasks` row of each learner plus both stream positions read in the same snapshot.
 */
export interface PlannerBaselineSource {
  getPlannerBaselinePage(request: PlannerBaselineRequest): Promise<PlannerBaselinePage>;
}
