/**
 * @fileoverview The ONE Progress boundary that materializes a `sr.review.recorded` v1 fact (W7-P; contract
 * `contracts/schema/events/sr-review-recorded.v1.json`, WAVE7_EXECUTION_BRIEF §4 W7-C, T4, T22).
 *
 * One fact per `sr_reviews` row a write records (`change = recorded`, the complete row) or removes (`change = removed`,
 * directly, by cascade or by import). Called inside the authoritative transaction AFTER the learner's learning-fact
 * sequence was allocated there. Copies only the declared fields, builds the strict envelope and validates it.
 */

import {
  SR_REVIEW_RECORDED_EVENT_TYPE,
  validateSrReviewRecordedEvent,
  type SrReviewRecordedEvent,
  type SrReviewRecordedPayload,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";
import { buildLearningFactEnvelope, hasLearningFactIdentity, type LearningFactEnvelopeFacts } from "./learning-fact-stream.js";

function declaredPayload(p: SrReviewRecordedPayload): SrReviewRecordedPayload {
  if (p.change === "removed") return { userId: p.userId, srReviewId: p.srReviewId, reviewItemId: p.reviewItemId, change: "removed", review: null };
  const r = p.review;
  return {
    userId: p.userId,
    srReviewId: p.srReviewId,
    reviewItemId: p.reviewItemId,
    change: "recorded",
    review: { result: r.result, stepBefore: r.stepBefore, stepAfter: r.stepAfter, reviewedAt: r.reviewedAt },
  };
}

/** Build + validate the final `sr.review.recorded` v1 fact. Throws if it cannot be made strictly valid. */
export function materializeSrReviewRecordedV1(
  facts: LearningFactEnvelopeFacts<SrReviewRecordedPayload>,
  context: StudySessionEventContext,
): SrReviewRecordedEvent {
  const envelope = buildLearningFactEnvelope(SR_REVIEW_RECORDED_EVENT_TYPE, { ...facts, payload: declaredPayload(facts.payload) }, context);
  if (!validateSrReviewRecordedEvent(envelope) || !hasLearningFactIdentity(envelope)) {
    throw new Error(`materializeSrReviewRecordedV1: fact failed concrete sr.review.recorded v1 validation (srReviewId=${facts.payload.srReviewId})`);
  }
  return envelope;
}
