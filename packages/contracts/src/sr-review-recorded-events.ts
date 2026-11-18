/**
 * @fileoverview Canonical runtime surface of the W7-C `sr.review.recorded` v1 fact
 * (`contracts/schema/events/sr-review-recorded.v1.json`; WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T22, C4).
 *
 * ONE `sr_reviews` row of a learner was recorded (`change: recorded`, `review` = the row) or disappeared
 * (`change: removed`, `review: null`; cascade or backup import). `result` is an OPEN 0-24 code-point code and the steps
 * the full SMALLINT range (T22). Parity-locked in `src/__tests__/sr-review-recorded-contract.test.ts` and
 * `neutral-parity.ts`. The producer is W7-P (R2).
 */

import {
  hasLearningExactKeys,
  isLearningFactEnvelope,
  isLearningLegacyCode24,
  isLearningLegacySmallint,
  isLearningLegacyTimestamp,
  isLearningRecord,
  isLearningUuid,
  type LearningFactEvent,
  type LearningLegacyTimestamp,
} from "./learning-text-digest.js";

export const SR_REVIEW_RECORDED_EVENT_TYPE = "sr.review.recorded" as const;
/** The closed producer-defined change (schema `SrReviewRecordedChange`). */
export const SR_REVIEW_RECORDED_CHANGES = ["recorded", "removed"] as const;
export type SrReviewRecordedChange = (typeof SR_REVIEW_RECORDED_CHANGES)[number];
/** The documented `result` values (informative only; the wire accepts any 0-24 code-point string). */
export const SR_REVIEW_KNOWN_RESULTS = ["unuttum", "kismen", "hatirladim"] as const;
export const SR_REVIEW_RECORDED_PAYLOAD_FIELDS = ["userId", "srReviewId", "reviewItemId", "change", "review"] as const;
export const SR_REVIEW_FACT_REVIEW_FIELDS = ["result", "stepBefore", "stepAfter", "reviewedAt"] as const;

/** The complete `sr_reviews` row of a recorded review (CLOSED). */
export interface SrReviewFactReview {
  result: string;
  stepBefore: number;
  stepAfter: number;
  reviewedAt: LearningLegacyTimestamp;
}

interface SrReviewRecordedPayloadBase {
  userId: string;
  srReviewId: string;
  reviewItemId: string;
}

export type SrReviewRecordedPayload =
  | (SrReviewRecordedPayloadBase & { change: "recorded"; review: SrReviewFactReview })
  | (SrReviewRecordedPayloadBase & { change: "removed"; review: null });

export type SrReviewRecordedEvent = LearningFactEvent<typeof SR_REVIEW_RECORDED_EVENT_TYPE, SrReviewRecordedPayload>;

export function isSrReviewFactReview(v: unknown): v is SrReviewFactReview {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, SR_REVIEW_FACT_REVIEW_FIELDS) &&
    isLearningLegacyCode24(v.result) &&
    isLearningLegacySmallint(v.stepBefore) &&
    isLearningLegacySmallint(v.stepAfter) &&
    isLearningLegacyTimestamp(v.reviewedAt)
  );
}

export function isSrReviewRecordedPayload(v: unknown): v is SrReviewRecordedPayload {
  if (!isLearningRecord(v) || !hasLearningExactKeys(v, SR_REVIEW_RECORDED_PAYLOAD_FIELDS)) return false;
  if (!isLearningUuid(v.userId) || !isLearningUuid(v.srReviewId) || !isLearningUuid(v.reviewItemId)) return false;
  if (v.change === "removed") return v.review === null;
  return v.change === "recorded" && isSrReviewFactReview(v.review);
}

/** STRICT validation of a concrete `sr.review.recorded` v1 event (strict enriched envelope + closed payload). */
export function validateSrReviewRecordedEvent(event: unknown): event is SrReviewRecordedEvent {
  return isLearningFactEnvelope(event, SR_REVIEW_RECORDED_EVENT_TYPE) && isSrReviewRecordedPayload(event.payload);
}
