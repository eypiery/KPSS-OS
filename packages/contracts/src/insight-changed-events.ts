/**
 * @fileoverview Canonical runtime surface for the W4-N Analytics insight PROJECTION SOURCE CONTRACT
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2; PLATFORM_ARCHITECTURE §R8–§R10):
 *
 *  - the `insight.changed` v1 event
 *    (`contracts/schema/events/insight-changed.v1.json`), and
 *  - the `analytics.getInsightSnapshot` v1 query
 *    (`contracts/schema/queries/analytics.get-insight-snapshot.v1.json`).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is kept equivalent to the RESOLVED schemas
 * and parity-locked in `src/__tests__/insight-source-contract.test.ts` (same pattern as
 * `assessment-exam-changed-events.ts` for W4-M — the services have no `ajv` dependency).
 *
 * The event is an ORDERED learner stream (`aggregateType` `learner_insights`, `aggregateId` = the learner's user id,
 * `aggregateVersion` = the gapless per-learner insight stream sequence). One event per insight whose state actually
 * changed, carrying that insight's COMPLETE live state (`deleted: false`) or, after the insight was removed (a backup
 * import replaced the learner's insights and did not write it back), a TOMBSTONE (`deleted: true` with only `userId`,
 * `insightId`, `deleted`) — exactly as `assessment.exam.changed` (W4-N §6). It does NOT use the §R9
 * self-contained-replacement exception — a consumer that has applied sequence N and receives N+2 must treat N+1 as a GAP.
 *
 * The live state and the tombstone are CLOSED (`additionalProperties: false`, contracts/VERSIONING.md): the predicates
 * reject any undeclared key there (no `ruleKey`, `dedupeKey` or `updatedAt`). The snapshot carries live states only.
 * The envelope and the query request / response objects stay open. Display text travels bounded (`title` 1–200, `body` 1–2000 code points); the producer degrades a stored value
 * outside the bound on the wire (truncation / placeholder / `null` key), never by failing the write.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";
import type { InsightSeverity, InsightStatus, InsightType } from "./analytics.js";

/** The semantic event type — the authoritative state of one insight of a learner changed (or it was removed). */
export const INSIGHT_CHANGED_EVENT_TYPE = "insight.changed" as const;

/** The v1 contract MAJOR (`x-contract.version` / `envelopeMajor`). */
export const INSIGHT_CHANGED_V1_CONTRACT_MAJOR = 1 as const;

/** The concrete envelope version a NEW v1 producer stamps. Callers never choose it. */
export const INSIGHT_CHANGED_V1_EVENT_VERSION = "1.0.0" as const;

/** The ordered aggregate: the learner's set of insights. */
export const INSIGHT_CHANGED_AGGREGATE_TYPE = "learner_insights" as const;

/** The producer identity stamped on the envelope (`x-contract.producer`). */
export const INSIGHT_CHANGED_PRODUCER = "kpss-analytics-api" as const;

/** Page-size bounds of the snapshot query (insights per page); the maximum is also the default. */
export const INSIGHT_SNAPSHOT_MIN_LIMIT = 1 as const;
export const INSIGHT_SNAPSHOT_MAX_LIMIT = 100 as const;

/** `title` bounds in Unicode code points. */
export const INSIGHT_TITLE_MIN_LENGTH = 1 as const;
export const INSIGHT_TITLE_MAX_LENGTH = 200 as const;

/** `body` bounds in Unicode code points. */
export const INSIGHT_BODY_MIN_LENGTH = 1 as const;
export const INSIGHT_BODY_MAX_LENGTH = 2000 as const;

/** The maximum `subjectId` / `topicId` length in Unicode code points (a longer stored key travels as `null`). */
export const INSIGHT_KEY_MAX_LENGTH = 128 as const;

/** The closed insight-type domain (the Analytics `InsightType` set / the owner's CHECK), in schema order. */
export const INSIGHT_TYPES = [
  "zayif_konu",
  "dusus_trendi",
  "yukselis_trendi",
  "tekrar_birikimi",
  "davranissal",
  "sure_yonetimi",
  "agirlik_sapmasi",
  "devir_tikanmasi",
] as const satisfies readonly InsightType[];

/** The closed severity domain (the Analytics `InsightSeverity` set), in schema order. */
export const INSIGHT_SEVERITIES = ["bilgi", "uyari", "kritik"] as const satisfies readonly InsightSeverity[];

/** The closed status domain (the Analytics `InsightStatus` set), in schema order. */
export const INSIGHT_STATUSES = ["aktif", "okundu", "cozuldu", "arsiv"] as const satisfies readonly InsightStatus[];

/** The typed failures of the snapshot query (neutral `GetInsightSnapshotFailureCode`). */
export const INSIGHT_SNAPSHOT_FAILURE_CODES = ["SNAPSHOT_STALE", "INVALID_CURSOR"] as const;
export type InsightSnapshotFailureCode = (typeof INSIGHT_SNAPSHOT_FAILURE_CODES)[number];

/** The declared (and only permitted) keys of a live insight state / a tombstone, in schema order. */
export const INSIGHT_LIVE_STATE_FIELDS = [
  "userId",
  "insightId",
  "deleted",
  "type",
  "severity",
  "status",
  "title",
  "body",
  "subjectId",
  "topicId",
  "createdAt",
] as const;
export const INSIGHT_TOMBSTONE_FIELDS = ["userId", "insightId", "deleted"] as const;

const CURSOR_MAX_LENGTH = 512;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** The schema's `createdAt` pattern (RFC 3339 UTC, `Z`, up to microseconds); the calendar date is checked separately. */
const UTC_TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?Z$/;
const V1_ENVELOPE_VERSION_RE = /^1\.\d+\.\d+$/;

const LIVE_FIELD_SET: ReadonlySet<string> = new Set(INSIGHT_LIVE_STATE_FIELDS);
const TOMBSTONE_FIELD_SET: ReadonlySet<string> = new Set(INSIGHT_TOMBSTONE_FIELDS);
const TYPE_SET: ReadonlySet<unknown> = new Set(INSIGHT_TYPES);
const SEVERITY_SET: ReadonlySet<unknown> = new Set(INSIGHT_SEVERITIES);
const STATUS_SET: ReadonlySet<unknown> = new Set(INSIGHT_STATUSES);

/**
 * The COMPLETE state of one live insight (generated `InsightLiveState`) — the live `insight.changed` v1 payload and,
 * unchanged, one snapshot insight.
 */
export interface InsightLiveState {
  userId: string;
  insightId: string;
  deleted: false;
  type: InsightType;
  severity: InsightSeverity;
  status: InsightStatus;
  /** 1–200 code points. */
  title: string;
  /** 1–2000 code points. */
  body: string;
  /** At most 128 code points, or `null`. */
  subjectId: string | null;
  /** At most 128 code points, or `null`. */
  topicId: string | null;
  /** RFC 3339 UTC (`Z`), up to microseconds — the snapshot ordering key. */
  createdAt: string;
}

/** The payload after the insight was removed (generated `InsightTombstone`): only the identity and `deleted: true`. */
export interface InsightTombstone {
  userId: string;
  insightId: string;
  deleted: true;
}

/** The `insight.changed` v1 payload: exactly one of a live state or a tombstone, discriminated by `deleted`. */
export type InsightState = InsightLiveState | InsightTombstone;

/** A concrete `insight.changed` v1 event: the strict enriched envelope narrowed to v1. */
export type InsightChangedEvent = EnrichedEventEnvelope<InsightState> & {
  type: typeof INSIGHT_CHANGED_EVENT_TYPE;
  payload: InsightState;
  aggregateType: typeof INSIGHT_CHANGED_AGGREGATE_TYPE;
  aggregateId: string;
  /** The learner insight stream sequence, an integer >= 1. */
  aggregateVersion: number;
};

/** `analytics.getInsightSnapshot` request (generated `GetInsightSnapshotRequest`). */
export interface InsightSnapshotRequest {
  userId: string;
  cursor?: string;
  limit?: number;
}

/** `analytics.getInsightSnapshot` response (generated `GetInsightSnapshotResponse`). */
export interface InsightSnapshotResponse {
  userId: string;
  /** The source watermark W — the learner insight stream sequence; the SAME on every page of one snapshot. */
  streamSequence: number;
  /** Every live insight (all statuses; never a tombstone), in snapshot order; at most {@link INSIGHT_SNAPSHOT_MAX_LIMIT}. */
  insights: InsightLiveState[];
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
 * `char_length`), NOT the UTF-16 code-unit `.length`.
 */
function isStringOfLength(v: unknown, min: number, max: number): v is string {
  if (typeof v !== "string") return false;
  // Fast path (min <= 1 only): code points <= code units, and a non-empty string has >= 1 code point.
  if (min <= 1 && v.length >= min && v.length <= max) return true;
  const n = Array.from(v).length;
  return n >= min && n <= max;
}

function hasExactlyKeys(o: Record<string, unknown>, fields: readonly string[], allowed: ReadonlySet<string>): boolean {
  return fields.every((f) => Object.prototype.hasOwnProperty.call(o, f)) && Object.keys(o).every((k) => allowed.has(k));
}

function isCursor(v: unknown): v is string {
  return isStringOfLength(v, 1, CURSOR_MAX_LENGTH);
}

function isNullableKey(v: unknown): v is string | null {
  return v === null || isStringOfLength(v, 0, INSIGHT_KEY_MAX_LENGTH);
}

function isCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= daysInMonth;
}

/**
 * True iff `value` is a valid `createdAt`: an RFC 3339 UTC timestamp `YYYY-MM-DDTHH:MM:SS[.f{1,6}]Z` on a real
 * calendar date (the schema's `pattern` + `format: date-time`; no leap second, no offset other than `Z`).
 */
export function isInsightUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = UTC_TIMESTAMP_RE.exec(value);
  if (m === null) return false;
  const d = ISO_DATE_RE.exec(m[1]);
  return d !== null && isCalendarDate(Number(d[1]), Number(d[2]), Number(d[3]));
}

/** True iff `value` is a valid closed `InsightLiveState` (every field required, `deleted === false`). */
export function isInsightLiveState(value: unknown): value is InsightLiveState {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, INSIGHT_LIVE_STATE_FIELDS, LIVE_FIELD_SET)) return false;
  if (!isUuid(value.userId) || !isUuid(value.insightId)) return false;
  if (value.deleted !== false) return false;
  if (!TYPE_SET.has(value.type) || !SEVERITY_SET.has(value.severity) || !STATUS_SET.has(value.status)) return false;
  if (!isStringOfLength(value.title, INSIGHT_TITLE_MIN_LENGTH, INSIGHT_TITLE_MAX_LENGTH)) return false;
  if (!isStringOfLength(value.body, INSIGHT_BODY_MIN_LENGTH, INSIGHT_BODY_MAX_LENGTH)) return false;
  if (!isNullableKey(value.subjectId) || !isNullableKey(value.topicId)) return false;
  return isInsightUtcTimestamp(value.createdAt);
}

/** True iff `value` is a valid closed `InsightTombstone` (exactly `userId`, `insightId`, `deleted: true`). */
export function isInsightTombstone(value: unknown): value is InsightTombstone {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, INSIGHT_TOMBSTONE_FIELDS, TOMBSTONE_FIELD_SET)) return false;
  return isUuid(value.userId) && isUuid(value.insightId) && value.deleted === true;
}

/** True iff `value` is a valid `insight.changed` payload: exactly one of a live state or a tombstone. */
export function isInsightState(value: unknown): value is InsightState {
  return isInsightLiveState(value) || isInsightTombstone(value);
}

/**
 * STRICT validation of a concrete `insight.changed` v1 event against the RESOLVED v1 schema domain: a valid M9.2
 * {@link isEnrichedEventEnvelope}, type exactly `insight.changed`, envelope version MAJOR `1`, aggregateType exactly
 * `learner_insights`, a UUID `aggregateId`, a REQUIRED integer `aggregateVersion >= 1`, and a valid
 * {@link isInsightState} payload (live or tombstone).
 *
 * It does NOT assert `aggregateId === payload.userId` (JSON Schema cannot express that cross-field rule); the Analytics
 * producer materializer and its relay source-contract fence assert it in addition — exactly as the Exams does.
 */
export function validateInsightChangedEvent(event: unknown): event is InsightChangedEvent {
  if (!isEnrichedEventEnvelope<InsightState>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (e.type !== INSIGHT_CHANGED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || !V1_ENVELOPE_VERSION_RE.test(e.version)) return false;
  if (e.aggregateType !== INSIGHT_CHANGED_AGGREGATE_TYPE) return false;
  if (!isUuid(e.aggregateId)) return false;
  if (!isIntInRange(e.aggregateVersion, 1, Number.MAX_SAFE_INTEGER)) return false;
  return isInsightState(e.payload);
}

/** True iff `value` is a valid snapshot `limit` (an integer within 1–100). */
export function isInsightSnapshotLimit(value: unknown): value is number {
  return isIntInRange(value, INSIGHT_SNAPSHOT_MIN_LIMIT, INSIGHT_SNAPSHOT_MAX_LIMIT);
}

/** True iff `value` is a valid `GetInsightSnapshotRequest` (schema domain; opaque cursor length only). */
export function isInsightSnapshotRequest(value: unknown): value is InsightSnapshotRequest {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (value.cursor !== undefined && !isCursor(value.cursor)) return false;
  if (value.limit !== undefined && !isInsightSnapshotLimit(value.limit)) return false;
  return true;
}

/**
 * True iff `value` is a valid `GetInsightSnapshotResponse`: at most {@link INSIGHT_SNAPSHOT_MAX_LIMIT} valid LIVE
 * insight states (never a tombstone). The page ORDER (`createdAt` desc, `insightId` asc) is a producer guarantee and is not checked here.
 */
export function isInsightSnapshotResponse(value: unknown): value is InsightSnapshotResponse {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (!isIntInRange(value.streamSequence, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (!Array.isArray(value.insights) || value.insights.length > INSIGHT_SNAPSHOT_MAX_LIMIT) return false;
  if (!value.insights.every(isInsightLiveState)) return false;
  if (value.nextCursor !== null && !isCursor(value.nextCursor)) return false;
  return true;
}
