/**
 * @fileoverview The ONE Progress boundary that materializes a `sr.item.state.changed` v1 fact (W7-P; contract
 * `contracts/schema/events/sr-item-state-changed.v1.json`, WAVE7_EXECUTION_BRIEF §4 W7-C, T4, T22, C4).
 *
 * The FULL review-item row state (incl. `created_at` / `updated_at`, the raw `ref_type` / `status` codes, the full
 * SMALLINT range and `"UNREPRESENTABLE"` for a date with no ISO form — never a tombstone for a live row, unlike the
 * W4-N `review.item.changed` v1) on the learner's `learner_learning_facts` stream. Every review-item write emits its
 * existing W4-N fact AND this one. Called inside the authoritative transaction AFTER the learning-fact sequence was
 * allocated there.
 */

import {
  SR_ITEM_STATE_CHANGED_EVENT_TYPE,
  validateSrItemStateChangedEvent,
  type SrItemStateChangedEvent,
  type SrItemStateChangedPayload,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";
import { buildLearningFactEnvelope, hasLearningFactIdentity, type LearningFactEnvelopeFacts } from "./learning-fact-stream.js";

function declaredPayload(p: SrItemStateChangedPayload): SrItemStateChangedPayload {
  if (p.deleted) return { userId: p.userId, reviewItemId: p.reviewItemId, deleted: true, state: null };
  const s = p.state;
  return {
    userId: p.userId,
    reviewItemId: p.reviewItemId,
    deleted: false,
    state: {
      refType: s.refType,
      topicId: s.topicId,
      wrongAnswerId: s.wrongAnswerId,
      currentStep: s.currentStep,
      nextReviewDate: s.nextReviewDate,
      status: s.status,
      lapseCount: s.lapseCount,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    },
  };
}

/** Build + validate the final `sr.item.state.changed` v1 fact. Throws if it cannot be made strictly valid. */
export function materializeSrItemStateChangedV1(
  facts: LearningFactEnvelopeFacts<SrItemStateChangedPayload>,
  context: StudySessionEventContext,
): SrItemStateChangedEvent {
  const envelope = buildLearningFactEnvelope(SR_ITEM_STATE_CHANGED_EVENT_TYPE, { ...facts, payload: declaredPayload(facts.payload) }, context);
  if (!validateSrItemStateChangedEvent(envelope) || !hasLearningFactIdentity(envelope)) {
    throw new Error(`materializeSrItemStateChangedV1: fact failed concrete sr.item.state.changed v1 validation (reviewItemId=${facts.payload.reviewItemId})`);
  }
  return envelope;
}
