/**
 * @fileoverview Canonical runtime surface of the W8-C Planner ROW DIGEST (`row_sha256`; WAVE8_EXECUTION_BRIEF §2 T6,
 * §4 "W8-C"; golden `contracts/conformance/planner.row-digest.v1.golden.json`).
 *
 * One digest, three producers that must agree bit for bit:
 *  - planner-api (W8-B's baseline route and W8-P's fact materializers, both through `PL/domain/planner-legacy-values.ts`);
 *  - the Spring Planner module (W8-D `PlannerRowDigest`, used by E's backfill and F's shadow);
 *  - this TS reference, used by the contract tests and K's independent recomputation.
 *
 * Definition. `rowSha256` = lowercase hex SHA-256 of the UTF-8 bytes of the CANONICAL JSON of the row's ROW STATE:
 *  - canonical JSON = planner-api `events/canonical-json.ts` rules: object keys sorted recursively by
 *    `Array.prototype.sort()` (UTF-16 code unit order; every key here is ASCII), arrays kept in order, then ECMAScript
 *    `JSON.stringify` with no whitespace (its string escaping: `"` and `\` escaped, U+0008/0009/000A/000C/000D as
 *    `\b \t \n \f \r`, every other code point below U+0020 as `\u00xx` lowercase hex, everything else literal UTF-8);
 *  - row state = the fact payload WITHOUT `cause`, `rowSha256` (and, for a task, `carryInput` / `reconcileInput`): every
 *    legacy column of the row in its T22 form, the learner's `userId` included, free text as its T19 `TextDigest`
 *    (`{length, sha256}` after key sorting), a topic key longer than 128 code points as `topicKeyOversize`. Booleans,
 *    integers (SMALLINT range) and `null` serialize as JSON literals.
 * The same legacy row yields the same digest from a baseline page and from a fact, so `snapshot@W == replay(1..W)` is
 * checkable row by row.
 *
 * Dependency-free (browser-safe package): the SHA-256 and UTF-8 encoder are the W7-C reference implementation
 * (`learning-text-digest.ts`), proven equal to Node `crypto` there and again in `planner-row-digest.test.ts`.
 */

import {
  computeTextDigest,
  hasLearningExactKeys,
  isLearningRecord,
  learningCodePointLength,
  learningSha256Hex,
  learningUtf8Bytes,
  type LearningLegacyDate,
  type LearningLegacyTimestamp,
  type TextDigest,
} from "./learning-text-digest.js";

/** The row-state fields of one `program_days` row (the `planner.program-day.state.changed` payload minus `cause` / `rowSha256`). */
export const PLANNER_PROGRAM_DAY_ROW_STATE_FIELDS = [
  "userId",
  "programDayId",
  "dayDate",
  "dayNumber",
  "phase",
  "isBuffer",
  "isExamDay",
  "isRestDay",
  "note",
  "editNote",
  "editedAt",
  "closedAt",
  "createdAt",
  "updatedAt",
] as const;

/** The row-state fields of one `tasks` row (the `planner.task.state.changed` payload minus `cause` / `rowSha256` / the inputs). */
export const PLANNER_TASK_ROW_STATE_FIELDS = [
  "userId",
  "taskId",
  "programDayId",
  "subjectKey",
  "topicKey",
  "topicKeyOversize",
  "type",
  "title",
  "targetQuestions",
  "status",
  "carriedFromTaskId",
  "carryCount",
  "sortOrder",
  "completedAt",
  "cancelNote",
  "createdAt",
  "updatedAt",
] as const;

/** The longest raw `tasks.topic_key` (in Unicode code points) the facts and the mirror carry inline (T2). */
export const PLANNER_TOPIC_KEY_MAX_LENGTH = 128 as const;

/** The canonical row state of one `program_days` row. */
export interface PlannerProgramDayRowState {
  userId: string;
  programDayId: string;
  dayDate: LearningLegacyDate;
  dayNumber: number;
  phase: string;
  isBuffer: boolean;
  isExamDay: boolean;
  isRestDay: boolean;
  note: TextDigest | null;
  editNote: TextDigest | null;
  editedAt: LearningLegacyTimestamp | null;
  closedAt: LearningLegacyTimestamp | null;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
}

/** The canonical row state of one `tasks` row. */
export interface PlannerTaskRowState {
  userId: string;
  taskId: string;
  programDayId: string;
  subjectKey: string | null;
  topicKey: string | null;
  topicKeyOversize: TextDigest | null;
  type: string;
  title: TextDigest;
  targetQuestions: number | null;
  status: string;
  carriedFromTaskId: string | null;
  carryCount: number;
  sortOrder: number;
  completedAt: LearningLegacyTimestamp | null;
  cancelNote: TextDigest | null;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
}

/** The T2 / T19 form of a raw `tasks.topic_key`: inline when <= 128 code points, else `null` plus its digest. */
export interface PlannerTopicKeyForm {
  topicKey: string | null;
  topicKeyOversize: TextDigest | null;
}

/**
 * The T2 / T19 topic-key form of a raw `tasks.topic_key` value: SQL NULL -> both `null`; at most 128 Unicode code points
 * (PostgreSQL `char_length`) -> the raw key inline; longer -> `topicKey: null` plus the `TextDigest` of the raw key.
 */
export function plannerTopicKeyForm(raw: string | null): PlannerTopicKeyForm {
  if (raw === null) return { topicKey: null, topicKeyOversize: null };
  if (learningCodePointLength(raw) <= PLANNER_TOPIC_KEY_MAX_LENGTH) return { topicKey: raw, topicKeyOversize: null };
  return { topicKey: null, topicKeyOversize: computeTextDigest(raw) };
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) out[key] = sortDeep((value as Record<string, unknown>)[key]);
    return out;
  }
  return value;
}

/** planner-api `canonicalJsonStringify`: keys sorted recursively, arrays in order, `JSON.stringify` without whitespace. */
export function plannerCanonicalJson(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

/** Lowercase hex SHA-256 of the UTF-8 bytes of the canonical JSON of `value` (no field check; see the typed helpers). */
export function plannerCanonicalSha256(value: unknown): string {
  return learningSha256Hex(learningUtf8Bytes(plannerCanonicalJson(value)));
}

function assertExactRowState(state: unknown, fields: readonly string[], what: string): asserts state is Record<string, unknown> {
  if (!isLearningRecord(state) || !hasLearningExactKeys(state, fields)) {
    throw new TypeError(`${what}: not an exact row state (expected exactly the keys ${fields.join(", ")})`);
  }
}

/** The `rowSha256` of one `program_days` row state (exactly {@link PLANNER_PROGRAM_DAY_ROW_STATE_FIELDS}, else throws). */
export function computePlannerProgramDayRowSha256(state: PlannerProgramDayRowState): string {
  assertExactRowState(state, PLANNER_PROGRAM_DAY_ROW_STATE_FIELDS, "computePlannerProgramDayRowSha256");
  return plannerCanonicalSha256(state);
}

/** The `rowSha256` of one `tasks` row state (exactly {@link PLANNER_TASK_ROW_STATE_FIELDS}, else throws). */
export function computePlannerTaskRowSha256(state: PlannerTaskRowState): string {
  assertExactRowState(state, PLANNER_TASK_ROW_STATE_FIELDS, "computePlannerTaskRowSha256");
  return plannerCanonicalSha256(state);
}

function pick<K extends string>(source: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>;
  for (const f of fields) out[f] = source[f];
  return out;
}

/** The row state carried by a `planner.program-day.state.changed` payload (drops `cause` / `rowSha256`). */
export function plannerProgramDayRowStateOf(payload: PlannerProgramDayRowState & Record<string, unknown>): PlannerProgramDayRowState {
  return pick(payload, PLANNER_PROGRAM_DAY_ROW_STATE_FIELDS) as unknown as PlannerProgramDayRowState;
}

/** The row state carried by a `planner.task.state.changed` payload (drops `cause` / `rowSha256` / the recorded inputs). */
export function plannerTaskRowStateOf(payload: PlannerTaskRowState & Record<string, unknown>): PlannerTaskRowState {
  return pick(payload, PLANNER_TASK_ROW_STATE_FIELDS) as unknown as PlannerTaskRowState;
}
