/**
 * @fileoverview Canonical runtime surface for the W4-N Progress review-item PROJECTION SOURCE CONTRACT
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1; PLATFORM_ARCHITECTURE §R8–§R10):
 *
 *  - the `review.item.changed` v1 event
 *    (`contracts/schema/events/review-item-changed.v1.json`), and
 *  - the `progress.getReviewItemSnapshot` v1 query
 *    (`contracts/schema/queries/progress.get-review-item-snapshot.v1.json`).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is kept equivalent to the RESOLVED schemas
 * and parity-locked in `src/__tests__/review-item-source-contract.test.ts` (same pattern as
 * `assessment-exam-changed-events.ts` for W4-M — the services have no `ajv` dependency).
 *
 * Review items (`sr_items`) are a SECOND aggregate of the Progress service, next to the study sessions: the event is an
 * ORDERED learner stream of its own (`aggregateType` `learner_review_items`, `aggregateId` = the learner's user id,
 * `aggregateVersion` = the gapless per-learner review-item stream sequence, separate from the study-session stream).
 * One event per changed review item, carrying that item's COMPLETE live state or, when the item disappears (a direct
 * delete, `ON DELETE CASCADE` from its wrong answer, a backup import), a TOMBSTONE (`deleted: true` with only `userId`,
 * `reviewItemId`, `deleted`). It does NOT use the §R9 self-contained-replacement exception — a consumer that has
 * applied sequence N and receives N+2 must treat N+1 as a GAP.
 *
 * The live state and the tombstone are CLOSED (`additionalProperties: false`, contracts/VERSIONING.md): the
 * predicates reject any undeclared key there. The envelope and the query request / response objects stay open.
 *
 * `refType` and `status` are the owner's VARCHAR(24) strings (1–24 code points), NOT closed enums, so that every value
 * the owner table can hold is representable (lesson a); the current domains are exported for consumers as
 * {@link REVIEW_ITEM_KNOWN_REF_TYPES} / {@link REVIEW_ITEM_KNOWN_STATUSES}.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";
import type { SrItemStatus, SrRefType, SrStep } from "./progress.js";

/** The semantic event type — the authoritative state of one review item of a learner changed (or it disappeared). */
export const REVIEW_ITEM_CHANGED_EVENT_TYPE = "review.item.changed" as const;

/** The v1 contract MAJOR (`x-contract.version` / `envelopeMajor`). */
export const REVIEW_ITEM_CHANGED_V1_CONTRACT_MAJOR = 1 as const;

/** The concrete envelope version a NEW v1 producer stamps. Callers never choose it. */
export const REVIEW_ITEM_CHANGED_V1_EVENT_VERSION = "1.0.0" as const;

/** The ordered aggregate: the learner's set of spaced-repetition review items. */
export const REVIEW_ITEM_CHANGED_AGGREGATE_TYPE = "learner_review_items" as const;

/** The producer identity stamped on the envelope (`x-contract.producer`). */
export const REVIEW_ITEM_CHANGED_PRODUCER = "kpss-progress-api" as const;

/** Page-size bounds of the snapshot query (review items per page); the maximum is also the default. */
export const REVIEW_ITEM_SNAPSHOT_MIN_LIMIT = 1 as const;
export const REVIEW_ITEM_SNAPSHOT_MAX_LIMIT = 200 as const;

/** `refType` / `status` bounds in Unicode code points — the owner's VARCHAR(24), never empty on the wire. */
export const REVIEW_ITEM_TEXT_MIN_LENGTH = 1 as const;
export const REVIEW_ITEM_TEXT_MAX_LENGTH = 24 as const;

/** The maximum `topicId` length in Unicode code points — the owner's VARCHAR(128). */
export const REVIEW_ITEM_TOPIC_ID_MAX_LENGTH = 128 as const;

/** Bounds of `lapseCount`: the owner's SMALLINT, never negative on the wire. */
export const REVIEW_ITEM_LAPSE_COUNT_MIN = 0 as const;
export const REVIEW_ITEM_LAPSE_COUNT_MAX = 32767 as const;

/** The closed ladder-step domain (the owner's CHECK and the shared `SrStep`), in schema order. */
export const REVIEW_ITEM_STEPS = [1, 3, 7, 14, 30] as const satisfies readonly SrStep[];
export type ReviewItemStep = (typeof REVIEW_ITEM_STEPS)[number];

/** The CURRENT `refType` domain (informative; the wire accepts any 1–24 code point string). */
export const REVIEW_ITEM_KNOWN_REF_TYPES = ["konu", "yanlis"] as const satisfies readonly SrRefType[];

/** The CURRENT `status` domain (informative; the wire accepts any 1–24 code point string). */
export const REVIEW_ITEM_KNOWN_STATUSES = ["aktif", "kalici", "donduruldu"] as const satisfies readonly SrItemStatus[];

/** The typed failures of the snapshot query (neutral `GetReviewItemSnapshotFailureCode`). */
export const REVIEW_ITEM_SNAPSHOT_FAILURE_CODES = ["SNAPSHOT_STALE", "INVALID_CURSOR"] as const;
export type ReviewItemSnapshotFailureCode = (typeof REVIEW_ITEM_SNAPSHOT_FAILURE_CODES)[number];

/** The declared (and only permitted) keys of a live state / tombstone, in schema order. */
export const REVIEW_ITEM_LIVE_STATE_FIELDS = [
  "userId",
  "reviewItemId",
  "deleted",
  "refType",
  "topicId",
  "wrongAnswerId",
  "currentStep",
  "nextReviewDate",
  "status",
  "lapseCount",
] as const;
export const REVIEW_ITEM_TOMBSTONE_FIELDS = ["userId", "reviewItemId", "deleted"] as const;

const CURSOR_MAX_LENGTH = 512;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const V1_ENVELOPE_VERSION_RE = /^1\.\d+\.\d+$/;

const LIVE_FIELD_SET: ReadonlySet<string> = new Set(REVIEW_ITEM_LIVE_STATE_FIELDS);
const TOMBSTONE_FIELD_SET: ReadonlySet<string> = new Set(REVIEW_ITEM_TOMBSTONE_FIELDS);
const STEP_SET: ReadonlySet<unknown> = new Set(REVIEW_ITEM_STEPS);

/**
 * The COMPLETE state of one live review item (generated `ReviewItemLiveState`) — the live `review.item.changed` v1
 * payload and, unchanged, one snapshot item.
 */
export interface ReviewItemLiveState {
  userId: string;
  reviewItemId: string;
  deleted: false;
  /** 1–24 code points (the owner's string; currently `konu` / `yanlis`). */
  refType: string;
  /** At most 128 code points, or `null`. */
  topicId: string | null;
  wrongAnswerId: string | null;
  currentStep: ReviewItemStep;
  /** `YYYY-MM-DD`. */
  nextReviewDate: string;
  /** 1–24 code points (the owner's string; currently `aktif` / `kalici` / `donduruldu`). */
  status: string;
  /** 0–32767. */
  lapseCount: number;
}

/** The payload after the item disappeared (generated `ReviewItemTombstone`): only the identity and `deleted: true`. */
export interface ReviewItemTombstone {
  userId: string;
  reviewItemId: string;
  deleted: true;
}

/** The `review.item.changed` v1 payload: exactly one of a live state or a tombstone, discriminated by `deleted`. */
export type ReviewItemState = ReviewItemLiveState | ReviewItemTombstone;

/** A concrete `review.item.changed` v1 event: the strict enriched envelope narrowed to v1. */
export type ReviewItemChangedEvent = EnrichedEventEnvelope<ReviewItemState> & {
  type: typeof REVIEW_ITEM_CHANGED_EVENT_TYPE;
  payload: ReviewItemState;
  aggregateType: typeof REVIEW_ITEM_CHANGED_AGGREGATE_TYPE;
  aggregateId: string;
  /** The learner review-item stream sequence, an integer >= 1. */
  aggregateVersion: number;
};

/** `progress.getReviewItemSnapshot` request (generated `GetReviewItemSnapshotRequest`). */
export interface ReviewItemSnapshotRequest {
  userId: string;
  cursor?: string;
  limit?: number;
}

/** `progress.getReviewItemSnapshot` response (generated `GetReviewItemSnapshotResponse`). */
export interface ReviewItemSnapshotResponse {
  userId: string;
  /** The source watermark W — the learner review-item stream sequence; the SAME on every page of one snapshot. */
  streamSequence: number;
  /** Live items only, in snapshot order; at most {@link REVIEW_ITEM_SNAPSHOT_MAX_LIMIT}. */
  reviewItems: ReviewItemLiveState[];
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

function isCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= daysInMonth;
}

/** True iff `value` is a real calendar date `YYYY-MM-DD` (the schema's `IsoDate` + `format: date`). */
export function isReviewItemIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  return isCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** True iff `value` is a valid ladder step (1, 3, 7, 14 or 30). */
export function isReviewItemStep(value: unknown): value is ReviewItemStep {
  return STEP_SET.has(value);
}

/** True iff `value` is a valid closed `ReviewItemLiveState` (every field required, `deleted === false`). */
export function isReviewItemLiveState(value: unknown): value is ReviewItemLiveState {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, REVIEW_ITEM_LIVE_STATE_FIELDS, LIVE_FIELD_SET)) return false;
  if (!isUuid(value.userId) || !isUuid(value.reviewItemId)) return false;
  if (value.deleted !== false) return false;
  if (!isStringOfLength(value.refType, REVIEW_ITEM_TEXT_MIN_LENGTH, REVIEW_ITEM_TEXT_MAX_LENGTH)) return false;
  if (value.topicId !== null && !isStringOfLength(value.topicId, 0, REVIEW_ITEM_TOPIC_ID_MAX_LENGTH)) return false;
  if (value.wrongAnswerId !== null && !isUuid(value.wrongAnswerId)) return false;
  if (!isReviewItemStep(value.currentStep)) return false;
  if (!isReviewItemIsoDate(value.nextReviewDate)) return false;
  if (!isStringOfLength(value.status, REVIEW_ITEM_TEXT_MIN_LENGTH, REVIEW_ITEM_TEXT_MAX_LENGTH)) return false;
  return isIntInRange(value.lapseCount, REVIEW_ITEM_LAPSE_COUNT_MIN, REVIEW_ITEM_LAPSE_COUNT_MAX);
}

/** True iff `value` is a valid closed `ReviewItemTombstone` (exactly `userId`, `reviewItemId`, `deleted: true`). */
export function isReviewItemTombstone(value: unknown): value is ReviewItemTombstone {
  if (!isRecord(value)) return false;
  if (!hasExactlyKeys(value, REVIEW_ITEM_TOMBSTONE_FIELDS, TOMBSTONE_FIELD_SET)) return false;
  return isUuid(value.userId) && isUuid(value.reviewItemId) && value.deleted === true;
}

/** True iff `value` is a valid `review.item.changed` payload: exactly one of a live state or a tombstone. */
export function isReviewItemState(value: unknown): value is ReviewItemState {
  return isReviewItemLiveState(value) || isReviewItemTombstone(value);
}

/**
 * STRICT validation of a concrete `review.item.changed` v1 event against the RESOLVED v1 schema domain: a valid M9.2
 * {@link isEnrichedEventEnvelope}, type exactly `review.item.changed`, envelope version MAJOR `1`, aggregateType
 * exactly `learner_review_items`, a UUID `aggregateId`, a REQUIRED integer `aggregateVersion >= 1`, and a valid
 * {@link isReviewItemState} payload (live or tombstone).
 *
 * It does NOT assert `aggregateId === payload.userId` (JSON Schema cannot express that cross-field rule); the Progress
 * producer materializer and its relay source-contract fence assert it in addition — exactly as the Exams does.
 */
export function validateReviewItemChangedEvent(event: unknown): event is ReviewItemChangedEvent {
  if (!isEnrichedEventEnvelope<ReviewItemState>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (e.type !== REVIEW_ITEM_CHANGED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || !V1_ENVELOPE_VERSION_RE.test(e.version)) return false;
  if (e.aggregateType !== REVIEW_ITEM_CHANGED_AGGREGATE_TYPE) return false;
  if (!isUuid(e.aggregateId)) return false;
  if (!isIntInRange(e.aggregateVersion, 1, Number.MAX_SAFE_INTEGER)) return false;
  return isReviewItemState(e.payload);
}

/** True iff `value` is a valid snapshot `limit` (an integer within 1–200). */
export function isReviewItemSnapshotLimit(value: unknown): value is number {
  return isIntInRange(value, REVIEW_ITEM_SNAPSHOT_MIN_LIMIT, REVIEW_ITEM_SNAPSHOT_MAX_LIMIT);
}

/** True iff `value` is a valid `GetReviewItemSnapshotRequest` (schema domain; opaque cursor length only). */
export function isReviewItemSnapshotRequest(value: unknown): value is ReviewItemSnapshotRequest {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (value.cursor !== undefined && !isCursor(value.cursor)) return false;
  if (value.limit !== undefined && !isReviewItemSnapshotLimit(value.limit)) return false;
  return true;
}

/**
 * True iff `value` is a valid `GetReviewItemSnapshotResponse`: live items only (never a tombstone), at most
 * {@link REVIEW_ITEM_SNAPSHOT_MAX_LIMIT}. The page ORDER (`nextReviewDate` asc, `reviewItemId` asc) is a producer
 * guarantee and is not checked here.
 */
export function isReviewItemSnapshotResponse(value: unknown): value is ReviewItemSnapshotResponse {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (!isIntInRange(value.streamSequence, 0, Number.MAX_SAFE_INTEGER)) return false;
  if (!Array.isArray(value.reviewItems) || value.reviewItems.length > REVIEW_ITEM_SNAPSHOT_MAX_LIMIT) return false;
  if (!value.reviewItems.every(isReviewItemLiveState)) return false;
  if (value.nextCursor !== null && !isCursor(value.nextCursor)) return false;
  return true;
}
