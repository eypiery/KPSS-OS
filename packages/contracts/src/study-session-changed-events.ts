/**
 * @fileoverview Canonical runtime surface for the W4-A Progress study-session
 * PROJECTION SOURCE CONTRACT (MIGRATION_ROADMAP §M14 Step 1,
 * PLATFORM_ARCHITECTURE §R8–§R10):
 *
 *  - the `study.session.changed` v1 event
 *    (`contracts/schema/events/study-session-changed.v1.json`), and
 *  - the `progress.getStudySessionSnapshot` v1 query
 *    (`contracts/schema/queries/progress.get-study-session-snapshot.v1.json`).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is
 * kept equivalent to the RESOLVED schemas and parity-locked in
 * `src/__tests__/study-session-source-contract.test.ts` (same pattern as
 * `study-session-events.ts` for `study.session.completed` v2 — `@kpss/progress-api`
 * has no `ajv` dependency).
 *
 * `study.session.changed` is a NEW semantic fact, not a payload major of
 * `study.session.completed`: `completed` is the immutable occurrence "a study
 * session was logged"; `changed` is the state-after fact on an ORDERED learner
 * stream (`aggregateVersion` = the learner study-session stream sequence).
 *
 * This event does NOT use the §R9 self-contained-replacement exception — a
 * consumer that has applied sequence N and receives N+2 must treat N+1 as a GAP.
 * Nothing in this module (or anywhere in W4-A) applies events: there is no
 * projection consumer here.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";

/** The semantic event type — the authoritative state of a study session changed. */
export const STUDY_SESSION_CHANGED_EVENT_TYPE = "study.session.changed" as const;

/** The v1 contract MAJOR (`x-contract.version` / `envelopeMajor`). */
export const STUDY_SESSION_CHANGED_V1_CONTRACT_MAJOR = 1 as const;

/** The concrete envelope version a NEW v1 producer stamps. Callers never choose it. */
export const STUDY_SESSION_CHANGED_V1_EVENT_VERSION = "1.0.0" as const;

/** The ordered aggregate: the learner's set of study sessions (NOT the per-session aggregate). */
export const STUDY_SESSION_CHANGED_AGGREGATE_TYPE = "learner_study_sessions" as const;

/** The typed failures of the snapshot query (neutral `GetStudySessionSnapshotFailureCode`). */
export const STUDY_SESSION_SNAPSHOT_FAILURE_CODES = ["SNAPSHOT_STALE", "INVALID_CURSOR"] as const;
export type StudySessionSnapshotFailureCode = (typeof STUDY_SESSION_SNAPSHOT_FAILURE_CODES)[number];

/**
 * Page-size bounds of the snapshot query. They reuse the existing accepted
 * `GET /v1/study-sessions` `limit` bound (1–200); the maximum is also the default.
 */
export const STUDY_SESSION_SNAPSHOT_MIN_LIMIT = 1 as const;
export const STUDY_SESSION_SNAPSHOT_MAX_LIMIT = 200 as const;

/** The SMALLINT ceiling of the authoritative `study_sessions` numeric columns. */
const SMALLINT_MAX = 32767;
const CURRICULUM_KEY_RE = /^[a-z][a-z0-9_-]*$/;
const CURRICULUM_KEY_MAX_LENGTH = 128;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const V1_ENVELOPE_VERSION_RE = /^1\.\d+\.\d+$/;
const CURSOR_MAX_LENGTH = 512;

/**
 * The projection-relevant authoritative state of ONE study session — the field
 * set shared by the non-deleted event payload and a snapshot item.
 */
export interface StudySessionProjectionState {
  studySessionId: string;
  /** The study date (`study_sessions.date`), `YYYY-MM-DD`; may be back-dated. */
  date: string;
  subjectId: string;
  topicId: string;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
  durationMin: number | null;
}

/** The `study.session.changed` v1 payload (generated `StudySessionChangedPayload`). */
export interface StudySessionChangedPayload extends StudySessionProjectionState {
  userId: string;
  /** `true` when the mutation removed the session; the state then carries its LAST state. */
  deleted: boolean;
}

/** A concrete `study.session.changed` v1 event: the strict enriched envelope narrowed to v1. */
export type StudySessionChangedEvent = EnrichedEventEnvelope<StudySessionChangedPayload> & {
  type: typeof STUDY_SESSION_CHANGED_EVENT_TYPE;
  payload: StudySessionChangedPayload;
  aggregateType: typeof STUDY_SESSION_CHANGED_AGGREGATE_TYPE;
  aggregateId: string;
  /** The learner study-session stream sequence, an integer >= 1. */
  aggregateVersion: number;
};

/** One snapshot item (generated `StudySessionSnapshotItem`). */
export type StudySessionSnapshotItem = StudySessionProjectionState;

/** `progress.getStudySessionSnapshot` request (generated `GetStudySessionSnapshotRequest`). */
export interface GetStudySessionSnapshotRequest {
  userId: string;
  cursor?: string;
  limit?: number;
}

/** `progress.getStudySessionSnapshot` response (generated `GetStudySessionSnapshotResponse`). */
export interface GetStudySessionSnapshotResponse {
  userId: string;
  /** The source watermark W — the learner stream sequence this page is consistent with. */
  streamSequence: number;
  items: StudySessionSnapshotItem[];
  nextCursor: string | null;
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

/** True iff `value` is a real calendar date `YYYY-MM-DD` (the schema's `IsoDate` + `format: date`). */
export function isStudySessionIsoDate(value: unknown): value is string {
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

/** True iff `value` is within the `StudySessionChangedCurriculumKey` wire domain (same as v2). */
export function isStudySessionChangedCurriculumKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= CURRICULUM_KEY_MAX_LENGTH &&
    CURRICULUM_KEY_RE.test(value)
  );
}

function isStateShape(p: Record<string, unknown>): boolean {
  if (!isUuid(p.studySessionId)) return false;
  if (!isStudySessionIsoDate(p.date)) return false;
  if (!isStudySessionChangedCurriculumKey(p.subjectId)) return false;
  if (!isStudySessionChangedCurriculumKey(p.topicId)) return false;
  if (!isIntInRange(p.questionCount, 0, SMALLINT_MAX)) return false;
  if (!isIntInRange(p.correct, 0, SMALLINT_MAX)) return false;
  if (!isIntInRange(p.wrong, 0, SMALLINT_MAX)) return false;
  if (!isIntInRange(p.blank, 0, SMALLINT_MAX)) return false;
  if (p.durationMin !== null && !isIntInRange(p.durationMin, 0, SMALLINT_MAX)) return false;
  // `durationMin` is REQUIRED (nullable): an absent key is not valid.
  if (!("durationMin" in p)) return false;
  return true;
}

/** True iff `value` is a valid `StudySessionChangedPayload` (every field required). */
export function isStudySessionChangedPayload(value: unknown): value is StudySessionChangedPayload {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  if (!isUuid(p.userId)) return false;
  if (typeof p.deleted !== "boolean") return false;
  return isStateShape(p);
}

/** True iff `value` is a valid `StudySessionSnapshotItem` (every field required). */
export function isStudySessionSnapshotItem(value: unknown): value is StudySessionSnapshotItem {
  if (typeof value !== "object" || value === null) return false;
  return isStateShape(value as Record<string, unknown>);
}

/**
 * STRICT validation of a concrete `study.session.changed` v1 event against the
 * RESOLVED v1 schema domain: a valid M9.2 {@link isEnrichedEventEnvelope}, type
 * exactly `study.session.changed`, envelope version MAJOR `1`, aggregateType
 * exactly `learner_study_sessions`, a UUID `aggregateId`, a REQUIRED integer
 * `aggregateVersion >= 1`, and a valid {@link isStudySessionChangedPayload}.
 *
 * It does NOT assert `aggregateId === payload.userId` (JSON Schema cannot express
 * that cross-field rule, and this predicate is parity-locked to the schema); the
 * Progress source-contract fence asserts it in addition.
 */
export function validateStudySessionChangedEvent(event: unknown): event is StudySessionChangedEvent {
  if (!isEnrichedEventEnvelope<StudySessionChangedPayload>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (e.type !== STUDY_SESSION_CHANGED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || !V1_ENVELOPE_VERSION_RE.test(e.version)) return false;
  if (e.aggregateType !== STUDY_SESSION_CHANGED_AGGREGATE_TYPE) return false;
  if (!isUuid(e.aggregateId)) return false;
  if (!isIntInRange(e.aggregateVersion, 1, Number.MAX_SAFE_INTEGER)) return false;
  if (!isStudySessionChangedPayload(e.payload)) return false;
  return true;
}

/** True iff `value` is a valid snapshot `limit` (an integer within the accepted bound). */
export function isStudySessionSnapshotLimit(value: unknown): value is number {
  return isIntInRange(value, STUDY_SESSION_SNAPSHOT_MIN_LIMIT, STUDY_SESSION_SNAPSHOT_MAX_LIMIT);
}

/** True iff `value` is a valid `GetStudySessionSnapshotRequest` (schema domain; opaque cursor length only). */
export function isGetStudySessionSnapshotRequest(value: unknown): value is GetStudySessionSnapshotRequest {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  if (!isUuid(r.userId)) return false;
  if (r.cursor !== undefined && !(typeof r.cursor === "string" && r.cursor.length >= 1 && r.cursor.length <= CURSOR_MAX_LENGTH)) {
    return false;
  }
  if (r.limit !== undefined && !isStudySessionSnapshotLimit(r.limit)) return false;
  return true;
}

/** True iff `value` is a valid `GetStudySessionSnapshotResponse` (schema domain). */
export function isGetStudySessionSnapshotResponse(value: unknown): value is GetStudySessionSnapshotResponse {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  if (!isUuid(r.userId)) return false;
  if (!isIntInRange(r.streamSequence, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (!Array.isArray(r.items) || !r.items.every(isStudySessionSnapshotItem)) return false;
  if (r.nextCursor !== null && !(typeof r.nextCursor === "string" && r.nextCursor.length >= 1 && r.nextCursor.length <= CURSOR_MAX_LENGTH)) {
    return false;
  }
  return true;
}
