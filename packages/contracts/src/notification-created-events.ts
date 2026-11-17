/**
 * @fileoverview Canonical runtime surface of the W11-C `notification.created` v1 event
 * (`contracts/schema/events/notification-created.v1.json`; WAVE11_EXECUTION_BRIEF §4 "W11-C", D-W11-2, D-W11-14).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is parity-locked to the RESOLVED schema in
 * `src/__tests__/notification-created-contract.test.ts` and at compile time in `neutral-parity.ts`.
 *
 * Producer outbox (same transaction as the business action; Social, W11-S) → relay (W11-R, off by default) →
 * `platform_event_backbone` → Notifications consumer (W11-R, off by default). The v1 vocabulary is CLOSED: source
 * `social`, kinds `social.follow` | `social.comment` | `social.like` (`mention` has no producer). The payload is CLOSED.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";

/** The semantic event type. */
export const NOTIFICATION_CREATED_EVENT_TYPE = "notification.created" as const;
/** The v1 contract MAJOR (`x-contract.version` / `envelopeMajor`). */
export const NOTIFICATION_CREATED_V1_CONTRACT_MAJOR = 1 as const;
/** The envelope version a v1 producer stamps. */
export const NOTIFICATION_CREATED_V1_EVENT_VERSION = "1.0.0" as const;
/** The aggregate kind; `aggregateId` = `payload.sourceKey`. */
export const NOTIFICATION_CREATED_AGGREGATE_TYPE = "notification-source" as const;
/** The producer identity Social stamps (`x-contract.producer`). */
export const NOTIFICATION_CREATED_SOCIAL_PRODUCER = "kpss-social-api" as const;

/** The closed vocabularies, in schema order. */
export const NOTIFICATION_SOURCE_CONTEXTS = ["social"] as const;
export type NotificationSourceContext = (typeof NOTIFICATION_SOURCE_CONTEXTS)[number];
export const NOTIFICATION_KINDS = ["social.follow", "social.comment", "social.like"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Bounds (schema-equal). */
export const NOTIFICATION_SOURCE_KEY_MAX_LENGTH = 128 as const;
export const NOTIFICATION_PARAMS_MAX_ENTRIES = 8 as const;
export const NOTIFICATION_PARAM_KEY_MAX_LENGTH = 32 as const;
export const NOTIFICATION_PARAM_VALUE_MAX_LENGTH = 128 as const;
/** A param key: a 1–32 character ASCII identifier. */
export const NOTIFICATION_PARAM_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;

/** The declared (and only permitted) payload keys, in schema order. */
export const NOTIFICATION_CREATED_PAYLOAD_FIELDS = ["sourceContext", "sourceKey", "recipientUserId", "kind", "params", "occurredAt"] as const;

/** The CLOSED v1 payload. */
export interface NotificationCreatedV1Payload {
  sourceContext: NotificationSourceContext;
  /** Producer-unique key of the causing fact, 1–128 characters (= envelope `aggregateId`). */
  sourceKey: string;
  recipientUserId: string;
  kind: NotificationKind;
  /** At most 8 entries; key <= 32 ASCII identifier chars; value <= 128 chars. */
  params: Record<string, string>;
  occurredAt: string;
}

/** A concrete `notification.created` v1 event (strict enriched envelope, v1-narrowed). */
export type NotificationCreatedV1Event = EnrichedEventEnvelope<NotificationCreatedV1Payload> & {
  type: typeof NOTIFICATION_CREATED_EVENT_TYPE;
  payload: NotificationCreatedV1Payload;
  aggregateType: typeof NOTIFICATION_CREATED_AGGREGATE_TYPE;
  aggregateId: string;
};

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const LINEAGE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PRODUCER_RE = /^[a-z][a-z0-9-]{0,63}$/;
const V1_VERSION_RE = /^1\.\d+\.\d+$/;
const ISO_DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Length in Unicode code points (the JSON Schema `maxLength` measure). */
function codePoints(s: string): number {
  return Array.from(s).length;
}

function isIsoDateTime(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = ISO_DATE_TIME_RE.exec(v);
  if (!m) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
  return day <= dim && hour <= 23 && minute <= 59 && second <= 60;
}

/** True iff `v` is a valid source key (1–128 code points). */
export function isNotificationSourceKey(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const n = codePoints(v);
  return n >= 1 && n <= NOTIFICATION_SOURCE_KEY_MAX_LENGTH;
}

/** True iff `v` is a valid params map (<= 8 entries, identifier keys <= 32, string values <= 128). */
export function isNotificationParams(v: unknown): v is Record<string, string> {
  if (!isRecord(v)) return false;
  const entries = Object.entries(v);
  if (entries.length > NOTIFICATION_PARAMS_MAX_ENTRIES) return false;
  return entries.every(
    ([k, val]) => NOTIFICATION_PARAM_KEY_PATTERN.test(k) && typeof val === "string" && codePoints(val) <= NOTIFICATION_PARAM_VALUE_MAX_LENGTH,
  );
}

/** True iff `v` is a valid CLOSED v1 payload. */
export function isNotificationCreatedV1Payload(v: unknown): v is NotificationCreatedV1Payload {
  if (!isRecord(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== NOTIFICATION_CREATED_PAYLOAD_FIELDS.length) return false;
  if (!keys.every((k) => (NOTIFICATION_CREATED_PAYLOAD_FIELDS as readonly string[]).includes(k))) return false;
  if (!(NOTIFICATION_SOURCE_CONTEXTS as readonly unknown[]).includes(v.sourceContext)) return false;
  if (!isNotificationSourceKey(v.sourceKey)) return false;
  if (typeof v.recipientUserId !== "string" || !UUID_RE.test(v.recipientUserId)) return false;
  if (!(NOTIFICATION_KINDS as readonly unknown[]).includes(v.kind)) return false;
  if (!isNotificationParams(v.params)) return false;
  return isIsoDateTime(v.occurredAt);
}

/**
 * STRICT validation of a concrete `notification.created` v1 event against the resolved schema domain: a valid M9.2
 * enriched envelope with a UUID `eventId`, type exactly `notification.created`, version MAJOR 1 (<= 16 chars),
 * bounded `traceId` / `producer`, aggregateType `notification-source`, a valid source key as `aggregateId` and a
 * valid closed payload. The cross-field rule `aggregateId === payload.sourceKey` is checked by
 * {@link hasNotificationCreatedAggregateIdentity}, not here (JSON Schema cannot express it).
 */
export function validateNotificationCreatedV1Event(event: unknown): event is NotificationCreatedV1Event {
  if (!isEnrichedEventEnvelope<NotificationCreatedV1Payload>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (typeof e.eventId !== "string" || !UUID_RE.test(e.eventId)) return false;
  if (e.type !== NOTIFICATION_CREATED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || e.version.length > 16 || !V1_VERSION_RE.test(e.version)) return false;
  if (!isIsoDateTime(e.occurredAt)) return false;
  if (typeof e.traceId !== "string" || !LINEAGE_RE.test(e.traceId)) return false;
  if (typeof e.producer !== "string" || !PRODUCER_RE.test(e.producer)) return false;
  if (e.aggregateType !== NOTIFICATION_CREATED_AGGREGATE_TYPE) return false;
  if (!isNotificationSourceKey(e.aggregateId)) return false;
  return isNotificationCreatedV1Payload(e.payload);
}

/** The producer / consumer cross-field rule: the aggregate is the causing fact. */
export function hasNotificationCreatedAggregateIdentity(event: NotificationCreatedV1Event): boolean {
  return event.aggregateId === event.payload.sourceKey;
}
