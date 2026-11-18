/**
 * @fileoverview Canonical runtime surface of the W7-C `sr.item.state.changed` v1 fact
 * (`contracts/schema/events/sr-item-state-changed.v1.json`; WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T22, C3, C4).
 *
 * The full-row state of ONE `sr_items` row of a learner changed, or the row disappeared (a cross-learner tombstone rides
 * the foreign learner's stream). Unlike `review.item.changed` v1 (untouched for read-api) it carries `createdAt` /
 * `updatedAt` and the RAW, undegraded values: `refType` / `status` are OPEN 0-24 code-point codes (empty included),
 * `currentStep` / `lapseCount` the full SMALLINT range (an off-ladder step is carried as is) and `nextReviewDate` a
 * `LegacyDate` (`UNREPRESENTABLE` included). `state` is `null` iff `deleted`. Parity-locked in
 * `src/__tests__/sr-item-state-changed-contract.test.ts` and `neutral-parity.ts`. The producer is W7-P (R2).
 */

import {
  hasLearningExactKeys,
  isLearningFactEnvelope,
  isLearningLegacyCode24,
  isLearningLegacyDate,
  isLearningLegacyKey128OrNull,
  isLearningLegacySmallint,
  isLearningLegacyTimestamp,
  isLearningRecord,
  isLearningUuid,
  isLearningUuidOrNull,
  type LearningFactEvent,
  type LearningLegacyDate,
  type LearningLegacyTimestamp,
} from "./learning-text-digest.js";

export const SR_ITEM_STATE_CHANGED_EVENT_TYPE = "sr.item.state.changed" as const;
/** The documented values (informative only; the wire accepts any 0-24 code-point string / any SMALLINT). */
export const SR_ITEM_KNOWN_REF_TYPES = ["konu", "yanlis"] as const;
export const SR_ITEM_KNOWN_STATUSES = ["aktif", "kalici", "donduruldu"] as const;
export const SR_ITEM_DOCUMENTED_LADDER = [1, 3, 7, 14, 30] as const;
export const SR_ITEM_STATE_CHANGED_PAYLOAD_FIELDS = ["userId", "reviewItemId", "deleted", "state"] as const;
export const SR_ITEM_FACT_STATE_FIELDS = [
  "refType",
  "topicId",
  "wrongAnswerId",
  "currentStep",
  "nextReviewDate",
  "status",
  "lapseCount",
  "createdAt",
  "updatedAt",
] as const;

/** The complete state of one `sr_items` row (CLOSED). */
export interface SrItemFactState {
  refType: string;
  topicId: string | null;
  wrongAnswerId: string | null;
  currentStep: number;
  nextReviewDate: LearningLegacyDate;
  status: string;
  lapseCount: number;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
}

interface SrItemStateChangedPayloadBase {
  userId: string;
  reviewItemId: string;
}

export type SrItemStateChangedPayload =
  | (SrItemStateChangedPayloadBase & { deleted: false; state: SrItemFactState })
  | (SrItemStateChangedPayloadBase & { deleted: true; state: null });

export type SrItemStateChangedEvent = LearningFactEvent<typeof SR_ITEM_STATE_CHANGED_EVENT_TYPE, SrItemStateChangedPayload>;

export function isSrItemFactState(v: unknown): v is SrItemFactState {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, SR_ITEM_FACT_STATE_FIELDS) &&
    isLearningLegacyCode24(v.refType) &&
    isLearningLegacyKey128OrNull(v.topicId) &&
    isLearningUuidOrNull(v.wrongAnswerId) &&
    isLearningLegacySmallint(v.currentStep) &&
    isLearningLegacyDate(v.nextReviewDate) &&
    isLearningLegacyCode24(v.status) &&
    isLearningLegacySmallint(v.lapseCount) &&
    isLearningLegacyTimestamp(v.createdAt) &&
    isLearningLegacyTimestamp(v.updatedAt)
  );
}

export function isSrItemStateChangedPayload(v: unknown): v is SrItemStateChangedPayload {
  if (!isLearningRecord(v) || !hasLearningExactKeys(v, SR_ITEM_STATE_CHANGED_PAYLOAD_FIELDS)) return false;
  if (!isLearningUuid(v.userId) || !isLearningUuid(v.reviewItemId)) return false;
  if (v.deleted === true) return v.state === null;
  return v.deleted === false && isSrItemFactState(v.state);
}

/** STRICT validation of a concrete `sr.item.state.changed` v1 event (strict enriched envelope + closed payload). */
export function validateSrItemStateChangedEvent(event: unknown): event is SrItemStateChangedEvent {
  return isLearningFactEnvelope(event, SR_ITEM_STATE_CHANGED_EVENT_TYPE) && isSrItemStateChangedPayload(event.payload);
}
