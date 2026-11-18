/**
 * @fileoverview Canonical runtime surface of the W8-C `planner.program-day.state.changed` v1 fact
 * (`contracts/schema/events/planner-program-day-state-changed.v1.json`; WAVE8_EXECUTION_BRIEF §2 T4, T6, T19, T22,
 * §4 "W8-C").
 *
 * The full-row state of ONE `program_days` row of a learner after a legacy Planner write, on the ONE per-learner
 * Planner fact stream (`learner_planner_facts`, gapless `planner_fact_stream.last_sequence`). Also the home of what
 * BOTH Planner facts share: the stream identity, the producer, the closed `cause` vocabulary, the size bound and the
 * strict envelope check (the schema keeps `LearnerPlannerFactsAggregateType` / `PlannerFactCause` in this module too).
 * Parity-locked in `src/__tests__/planner-program-day-state-changed-contract.test.ts` and `neutral-parity.ts`.
 * The producer is W8-P; the platform relay W8-T (off by default); the consumer the Spring shadow W8-F (never wired).
 */

import { isEnrichedEventEnvelope, type EnrichedEventEnvelope } from "./events.js";
import {
  hasLearningExactKeys,
  isLearningLegacyDate,
  isLearningLegacySmallint,
  isLearningLegacyTimestamp,
  isLearningLegacyTimestampOrNull,
  isLearningRecord,
  isLearningUuid,
  isTextDigestOrNull,
  learningCodePointLength,
  LEARNING_SHA256_HEX_PATTERN,
} from "./learning-text-digest.js";
import { computePlannerProgramDayRowSha256, plannerProgramDayRowStateOf, type PlannerProgramDayRowState } from "./planner-row-digest.js";

// ---------------------------------------------------------------------------------------------------------------------
// Shared by both Planner facts (T4)
// ---------------------------------------------------------------------------------------------------------------------

/** The ONE Wave 8 per-learner Planner fact stream (`aggregateType`); `aggregateId` = the learner's user id. */
export const LEARNER_PLANNER_FACTS_AGGREGATE_TYPE = "learner_planner_facts" as const;
/** The producer identity planner-api stamps on every Planner fact (the same as `planner.day.changed`). */
export const PLANNER_FACT_PRODUCER = "kpss-planner-api" as const;
/** The v1 contract MAJOR of both Planner facts. */
export const PLANNER_FACT_V1_CONTRACT_MAJOR = 1 as const;
/** The envelope version a v1 producer stamps on every Planner fact. */
export const PLANNER_FACT_V1_EVENT_VERSION = "1.0.0" as const;
/** Size bound of one Planner fact envelope (T4: each envelope <= 8 192 B; the max-size goldens prove it). */
export const PLANNER_FACT_MAX_SERIALIZED_BYTES = 8192 as const;
/** The open legacy `VARCHAR(32)` codes (`phase`, `type`, `status`): 0-32 Unicode code points, raw. */
export const PLANNER_LEGACY_CODE_MAX_LENGTH = 32 as const;

/** The legacy writer whose statement wrote the row (T4), closed and producer-defined (schema `PlannerFactCause`). */
export const PLANNER_FACT_CAUSES = ["provisioned", "task_status_set", "rest_day", "carryover", "sealed", "reconciled", "appended", "imported"] as const;
export type PlannerFactCause = (typeof PLANNER_FACT_CAUSES)[number];

const LINEAGE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PRODUCER_RE = /^[a-z][a-z0-9-]{0,63}$/;
const V1_VERSION_RE = /^1\.\d+\.\d+$/;
const ISO_DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/;

export function isPlannerFactCause(v: unknown): v is PlannerFactCause {
  return typeof v === "string" && (PLANNER_FACT_CAUSES as readonly string[]).includes(v);
}

/** An open legacy `VARCHAR(32)` code: any string of 0-32 code points (empty and unknown values included, T22). */
export function isPlannerLegacyCode32(v: unknown): v is string {
  return typeof v === "string" && learningCodePointLength(v) <= PLANNER_LEGACY_CODE_MAX_LENGTH;
}

/** A `rowSha256`: 64 lowercase hex characters. */
export function isPlannerRowSha256(v: unknown): v is string {
  return typeof v === "string" && LEARNING_SHA256_HEX_PATTERN.test(v);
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

/** A concrete Planner fact envelope (strict enriched, v1-narrowed) carrying payload `P`. */
export type PlannerFactEvent<TType extends string, P> = EnrichedEventEnvelope<P> & {
  type: TType;
  payload: P;
  aggregateType: typeof LEARNER_PLANNER_FACTS_AGGREGATE_TYPE;
  aggregateId: string;
  aggregateVersion: number;
};

/**
 * STRICT check of the envelope part of a Planner fact: a valid M9.2 enriched envelope with a UUID `eventId`, the exact
 * `type`, version MAJOR 1 (<= 16 chars), an ISO `occurredAt`, LineageId `traceId`, bounded `producer`, aggregate type
 * `learner_planner_facts`, a UUID `aggregateId` and an integer `aggregateVersion` >= 1. The payload is checked by the
 * caller's payload predicate.
 */
export function isPlannerFactEnvelope(event: unknown, type: string): event is PlannerFactEvent<string, unknown> {
  if (!isEnrichedEventEnvelope(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (!isLearningUuid(e.eventId)) return false;
  if (e.type !== type) return false;
  if (typeof e.version !== "string" || e.version.length > 16 || !V1_VERSION_RE.test(e.version)) return false;
  if (!isIsoDateTime(e.occurredAt)) return false;
  if (typeof e.traceId !== "string" || !LINEAGE_RE.test(e.traceId)) return false;
  if (typeof e.producer !== "string" || !PRODUCER_RE.test(e.producer)) return false;
  if (e.aggregateType !== LEARNER_PLANNER_FACTS_AGGREGATE_TYPE) return false;
  if (!isLearningUuid(e.aggregateId)) return false;
  return typeof e.aggregateVersion === "number" && Number.isInteger(e.aggregateVersion) && e.aggregateVersion >= 1;
}

/** The producer-side cross-field rule of both Planner facts: the stream key is the payload's learner. */
export function hasPlannerFactAggregateIdentity(event: { aggregateId: string; payload: { userId: string } }): boolean {
  return event.aggregateId === event.payload.userId;
}

// ---------------------------------------------------------------------------------------------------------------------
// planner.program-day.state.changed v1
// ---------------------------------------------------------------------------------------------------------------------

export const PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE = "planner.program-day.state.changed" as const;
export const PLANNER_PROGRAM_DAY_STATE_CHANGED_PAYLOAD_FIELDS = [
  "userId",
  "programDayId",
  "cause",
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
  "rowSha256",
] as const;

/** The CLOSED payload: the complete `program_days` row state, the writer and the row digest. */
export interface PlannerProgramDayStateChangedPayload extends PlannerProgramDayRowState {
  cause: PlannerFactCause;
  rowSha256: string;
}

export type PlannerProgramDayStateChangedEvent = PlannerFactEvent<
  typeof PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE,
  PlannerProgramDayStateChangedPayload
>;

export function isPlannerProgramDayStateChangedPayload(v: unknown): v is PlannerProgramDayStateChangedPayload {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, PLANNER_PROGRAM_DAY_STATE_CHANGED_PAYLOAD_FIELDS) &&
    isLearningUuid(v.userId) &&
    isLearningUuid(v.programDayId) &&
    isPlannerFactCause(v.cause) &&
    isLearningLegacyDate(v.dayDate) &&
    isLearningLegacySmallint(v.dayNumber) &&
    isPlannerLegacyCode32(v.phase) &&
    typeof v.isBuffer === "boolean" &&
    typeof v.isExamDay === "boolean" &&
    typeof v.isRestDay === "boolean" &&
    isTextDigestOrNull(v.note) &&
    isTextDigestOrNull(v.editNote) &&
    isLearningLegacyTimestampOrNull(v.editedAt) &&
    isLearningLegacyTimestampOrNull(v.closedAt) &&
    isLearningLegacyTimestamp(v.createdAt) &&
    isLearningLegacyTimestamp(v.updatedAt) &&
    isPlannerRowSha256(v.rowSha256)
  );
}

/** STRICT validation of a concrete `planner.program-day.state.changed` v1 event (strict enriched envelope + closed payload). */
export function validatePlannerProgramDayStateChangedEvent(event: unknown): event is PlannerProgramDayStateChangedEvent {
  return isPlannerFactEnvelope(event, PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE) && isPlannerProgramDayStateChangedPayload(event.payload);
}

/** The cross-field digest rule (T6): `rowSha256` equals the digest recomputed over the payload's row state. */
export function hasPlannerProgramDayFactRowDigest(payload: PlannerProgramDayStateChangedPayload): boolean {
  return payload.rowSha256 === computePlannerProgramDayRowSha256(plannerProgramDayRowStateOf(payload as PlannerProgramDayStateChangedPayload & Record<string, unknown>));
}
