/**
 * @fileoverview Canonical runtime surface for the W4-L Planner PROJECTION SOURCE
 * CONTRACT (docs/architecture/W4L_PLANNER_SOURCE.md §2; PLATFORM_ARCHITECTURE
 * §R8–§R10):
 *
 *  - the `planner.day.changed` v1 event
 *    (`contracts/schema/events/planner-day-changed.v1.json`), and
 *  - the `planner.getDaySnapshot` v1 query
 *    (`contracts/schema/queries/planner.get-day-snapshot.v1.json`).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is
 * kept equivalent to the RESOLVED schemas and parity-locked in
 * `src/__tests__/planner-day-source-contract.test.ts` (same pattern as
 * `study-session-changed-events.ts` for W4-A — the services have no `ajv`
 * dependency).
 *
 * The event is an ORDERED learner stream (`aggregateType` `learner_planner_days`,
 * `aggregateId` = the learner's user id, `aggregateVersion` = the gapless
 * per-learner planner stream sequence). One event per changed program day,
 * carrying that day's COMPLETE state (the day plus all of its tasks). It does
 * NOT use the §R9 self-contained-replacement exception — a consumer that has
 * applied sequence N and receives N+2 must treat N+1 as a GAP.
 *
 * Unlike the open (tolerant-reader) study-session payload, the day and task
 * objects are CLOSED (`additionalProperties: false`, contracts/VERSIONING.md):
 * the predicates below reject any undeclared key there. The envelope and the
 * query request / response objects stay open.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";
import type { PlannerPhase, PlannerTaskStatus, PlannerTaskType } from "./planner.js";

/** The semantic event type — the authoritative state of one program day of a learner changed. */
export const PLANNER_DAY_CHANGED_EVENT_TYPE = "planner.day.changed" as const;

/** The v1 contract MAJOR (`x-contract.version` / `envelopeMajor`). */
export const PLANNER_DAY_CHANGED_V1_CONTRACT_MAJOR = 1 as const;

/** The concrete envelope version a NEW v1 producer stamps. Callers never choose it. */
export const PLANNER_DAY_CHANGED_V1_EVENT_VERSION = "1.0.0" as const;

/** The ordered aggregate: the learner's set of planner program days. */
export const PLANNER_DAY_CHANGED_AGGREGATE_TYPE = "learner_planner_days" as const;

/** The producer identity stamped on the envelope (`x-contract.producer`). */
export const PLANNER_DAY_CHANGED_PRODUCER = "kpss-planner-api" as const;

/** Page-size bounds of the snapshot query (program days per page); the maximum is also the default. */
export const PLANNER_DAY_SNAPSHOT_MIN_LIMIT = 1 as const;
export const PLANNER_DAY_SNAPSHOT_MAX_LIMIT = 100 as const;

/** The maximum number of tasks one program day carries on the wire. */
export const PLANNER_DAY_MAX_TASKS = 100 as const;

/**
 * The task `title` bounds in Unicode code points (W4-L D1): 1–200. The Planner refuses a title outside them with a
 * 400 at every entry point (append, import) BEFORE any write instead of failing at event materialization.
 */
export const PLANNER_TASK_TITLE_MIN_LENGTH = 1 as const;
export const PLANNER_TASK_TITLE_MAX_LENGTH = 200 as const;

/**
 * The maximum length (Unicode code points) of a task `subjectKey` / `topicKey` — the owner's own identifier width
 * (W4-L D5, which replaced the interim D1 bound of 64).
 */
export const PLANNER_TASK_CATALOG_KEY_MAX_LENGTH = 128 as const;

/** The typed failures of the snapshot query (neutral `GetPlannerDaySnapshotFailureCode`). */
export const PLANNER_DAY_SNAPSHOT_FAILURE_CODES = ["SNAPSHOT_STALE", "INVALID_CURSOR"] as const;
export type PlannerDaySnapshotFailureCode = (typeof PLANNER_DAY_SNAPSHOT_FAILURE_CODES)[number];

/** The closed enum domains (planner DDL CHECK sets), in schema order. */
export const PLANNER_DAY_PHASES = ["temel", "gelisim", "deneme", "taper", "sinav"] as const satisfies readonly PlannerPhase[];
export const PLANNER_TASK_TYPES = [
  "konu_calisma",
  "soru_cozumu",
  "tekrar",
  "deneme",
  "deneme_analizi",
  "yanlis_analizi",
] as const satisfies readonly PlannerTaskType[];
export const PLANNER_TASK_STATUSES = ["bekliyor", "tamamlandi", "devredildi", "iptal"] as const satisfies readonly PlannerTaskStatus[];

/** The declared (and only permitted) keys of a day / task object, in schema order. */
export const PLANNER_DAY_STATE_FIELDS = [
  "userId",
  "programDayId",
  "date",
  "dayNumber",
  "phase",
  "isBuffer",
  "isRestDay",
  "isExamDay",
  "closed",
  "tasks",
] as const;
export const PLANNER_TASK_STATE_FIELDS = [
  "taskId",
  "type",
  "status",
  "title",
  "subjectKey",
  "topicKey",
  "targetQuestions",
  "carried",
  "sortOrder",
] as const;

const DAY_NUMBER_MIN = 1;
const DAY_NUMBER_MAX = 82;
const SMALLINT_MIN = -32768;
const SMALLINT_MAX = 32767;
const CURSOR_MAX_LENGTH = 512;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const V1_ENVELOPE_VERSION_RE = /^1\.\d+\.\d+$/;

const DAY_FIELD_SET: ReadonlySet<string> = new Set(PLANNER_DAY_STATE_FIELDS);
const TASK_FIELD_SET: ReadonlySet<string> = new Set(PLANNER_TASK_STATE_FIELDS);
const PHASE_SET: ReadonlySet<string> = new Set(PLANNER_DAY_PHASES);
const TASK_TYPE_SET: ReadonlySet<string> = new Set(PLANNER_TASK_TYPES);
const TASK_STATUS_SET: ReadonlySet<string> = new Set(PLANNER_TASK_STATUSES);

/** One task of a program day (generated `PlannerTaskState`). */
export interface PlannerTaskState {
  taskId: string;
  type: PlannerTaskType;
  status: PlannerTaskStatus;
  /** 1–200 characters — the only free text this contract carries. */
  title: string;
  subjectKey: string | null;
  topicKey: string | null;
  targetQuestions: number | null;
  /** `carried_from_task_id IS NOT NULL`. */
  carried: boolean;
  sortOrder: number;
}

/**
 * The COMPLETE state of one program day (generated `PlannerDayState`) — the
 * `planner.day.changed` v1 payload and, unchanged, one snapshot day.
 */
export interface PlannerDayState {
  userId: string;
  programDayId: string;
  /** `YYYY-MM-DD`, unique per learner. */
  date: string;
  dayNumber: number;
  phase: PlannerPhase;
  isBuffer: boolean;
  isRestDay: boolean;
  isExamDay: boolean;
  /** `closed_at IS NOT NULL`. */
  closed: boolean;
  /** Ordered by `sortOrder`, then `taskId`; at most {@link PLANNER_DAY_MAX_TASKS}. */
  tasks: PlannerTaskState[];
}

/** A concrete `planner.day.changed` v1 event: the strict enriched envelope narrowed to v1. */
export type PlannerDayChangedEvent = EnrichedEventEnvelope<PlannerDayState> & {
  type: typeof PLANNER_DAY_CHANGED_EVENT_TYPE;
  payload: PlannerDayState;
  aggregateType: typeof PLANNER_DAY_CHANGED_AGGREGATE_TYPE;
  aggregateId: string;
  /** The learner planner stream sequence, an integer >= 1. */
  aggregateVersion: number;
};

/** `planner.getDaySnapshot` request (generated `GetPlannerDaySnapshotRequest`). */
export interface PlannerDaySnapshotRequest {
  userId: string;
  cursor?: string;
  limit?: number;
}

/** `planner.getDaySnapshot` response (generated `GetPlannerDaySnapshotResponse`). */
export interface PlannerDaySnapshotResponse {
  userId: string;
  /** The source watermark W — the learner planner stream sequence; the SAME on every page of one snapshot. */
  streamSequence: number;
  /** Ascending `date`; at most {@link PLANNER_DAY_SNAPSHOT_MAX_LIMIT}. */
  days: PlannerDayState[];
  nextCursor: string | null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

/**
 * String length in Unicode code points — the JSON Schema `minLength` / `maxLength` measure (and Postgres
 * `char_length`), NOT the UTF-16 code-unit `.length`: a 200-emoji title is 200 long here, as Ajv counts it.
 */
function codePointLength(s: string): number {
  return Array.from(s).length;
}

function isStringOfLength(v: unknown, min: number, max: number): v is string {
  if (typeof v !== "string") return false;
  // Fast path (min <= 1 only): code points <= code units, and a non-empty string has >= 1 code point.
  if (min <= 1 && v.length >= min && v.length <= max) return true;
  const n = codePointLength(v);
  return n >= min && n <= max;
}

function hasOnlyKeys(o: Record<string, unknown>, allowed: ReadonlySet<string>): boolean {
  return Object.keys(o).every((k) => allowed.has(k));
}

function hasAllKeys(o: Record<string, unknown>, fields: readonly string[]): boolean {
  return fields.every((f) => Object.prototype.hasOwnProperty.call(o, f));
}

function isBoundedNullableString(v: unknown, maxLength: number): v is string | null {
  return v === null || isStringOfLength(v, 0, maxLength);
}

function isCursor(v: unknown): v is string {
  return isStringOfLength(v, 1, CURSOR_MAX_LENGTH);
}

/** True iff `value` is a real calendar date `YYYY-MM-DD` (the schema's `IsoDate` + `format: date`). */
export function isPlannerIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= daysInMonth;
}

/** True iff `value` is a valid closed `PlannerTaskState` (every field required, no undeclared key). */
export function isPlannerTaskState(value: unknown): value is PlannerTaskState {
  if (!isRecord(value)) return false;
  if (!hasAllKeys(value, PLANNER_TASK_STATE_FIELDS) || !hasOnlyKeys(value, TASK_FIELD_SET)) return false;
  if (!isUuid(value.taskId)) return false;
  if (typeof value.type !== "string" || !TASK_TYPE_SET.has(value.type)) return false;
  if (typeof value.status !== "string" || !TASK_STATUS_SET.has(value.status)) return false;
  if (!isStringOfLength(value.title, PLANNER_TASK_TITLE_MIN_LENGTH, PLANNER_TASK_TITLE_MAX_LENGTH)) return false;
  if (!isBoundedNullableString(value.subjectKey, PLANNER_TASK_CATALOG_KEY_MAX_LENGTH)) return false;
  if (!isBoundedNullableString(value.topicKey, PLANNER_TASK_CATALOG_KEY_MAX_LENGTH)) return false;
  if (value.targetQuestions !== null && !isIntInRange(value.targetQuestions, 0, SMALLINT_MAX)) return false;
  if (typeof value.carried !== "boolean") return false;
  if (!isIntInRange(value.sortOrder, SMALLINT_MIN, SMALLINT_MAX)) return false;
  return true;
}

/**
 * True iff `value` is a valid closed `PlannerDayState` (every field required, no
 * undeclared key, at most {@link PLANNER_DAY_MAX_TASKS} valid tasks).
 *
 * Schema domain only: the task ORDER (`sortOrder`, then `taskId`) is a producer
 * guarantee JSON Schema cannot express and is not checked here.
 */
export function isPlannerDayState(value: unknown): value is PlannerDayState {
  if (!isRecord(value)) return false;
  if (!hasAllKeys(value, PLANNER_DAY_STATE_FIELDS) || !hasOnlyKeys(value, DAY_FIELD_SET)) return false;
  if (!isUuid(value.userId)) return false;
  if (!isUuid(value.programDayId)) return false;
  if (!isPlannerIsoDate(value.date)) return false;
  if (!isIntInRange(value.dayNumber, DAY_NUMBER_MIN, DAY_NUMBER_MAX)) return false;
  if (typeof value.phase !== "string" || !PHASE_SET.has(value.phase)) return false;
  if (typeof value.isBuffer !== "boolean") return false;
  if (typeof value.isRestDay !== "boolean") return false;
  if (typeof value.isExamDay !== "boolean") return false;
  if (typeof value.closed !== "boolean") return false;
  if (!Array.isArray(value.tasks) || value.tasks.length > PLANNER_DAY_MAX_TASKS) return false;
  return value.tasks.every(isPlannerTaskState);
}

/**
 * STRICT validation of a concrete `planner.day.changed` v1 event against the
 * RESOLVED v1 schema domain: a valid M9.2 {@link isEnrichedEventEnvelope}, type
 * exactly `planner.day.changed`, envelope version MAJOR `1`, aggregateType
 * exactly `learner_planner_days`, a UUID `aggregateId`, a REQUIRED integer
 * `aggregateVersion >= 1`, and a valid closed {@link isPlannerDayState} payload.
 *
 * It does NOT assert `aggregateId === payload.userId` (JSON Schema cannot express
 * that cross-field rule, and this predicate is parity-locked to the schema); the
 * Planner producer materializer and its relay source-contract fence assert it in
 * addition — exactly as the Progress `study.session.changed` producer does.
 */
export function validatePlannerDayChangedEvent(event: unknown): event is PlannerDayChangedEvent {
  if (!isEnrichedEventEnvelope<PlannerDayState>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (e.type !== PLANNER_DAY_CHANGED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || !V1_ENVELOPE_VERSION_RE.test(e.version)) return false;
  if (e.aggregateType !== PLANNER_DAY_CHANGED_AGGREGATE_TYPE) return false;
  if (!isUuid(e.aggregateId)) return false;
  if (!isIntInRange(e.aggregateVersion, 1, Number.MAX_SAFE_INTEGER)) return false;
  if (!isPlannerDayState(e.payload)) return false;
  return true;
}

/** True iff `value` is a valid snapshot `limit` (an integer within 1–100). */
export function isPlannerDaySnapshotLimit(value: unknown): value is number {
  return isIntInRange(value, PLANNER_DAY_SNAPSHOT_MIN_LIMIT, PLANNER_DAY_SNAPSHOT_MAX_LIMIT);
}

/** True iff `value` is a valid `GetPlannerDaySnapshotRequest` (schema domain; opaque cursor length only). */
export function isPlannerDaySnapshotRequest(value: unknown): value is PlannerDaySnapshotRequest {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (value.cursor !== undefined && !isCursor(value.cursor)) return false;
  if (value.limit !== undefined && !isPlannerDaySnapshotLimit(value.limit)) return false;
  return true;
}

/** True iff `value` is a valid `GetPlannerDaySnapshotResponse` (schema domain). */
export function isPlannerDaySnapshotResponse(value: unknown): value is PlannerDaySnapshotResponse {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (!isIntInRange(value.streamSequence, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (!Array.isArray(value.days) || value.days.length > PLANNER_DAY_SNAPSHOT_MAX_LIMIT) return false;
  if (!value.days.every(isPlannerDayState)) return false;
  if (value.nextCursor !== null && !isCursor(value.nextCursor)) return false;
  return true;
}
