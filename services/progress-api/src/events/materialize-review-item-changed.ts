/**
 * @fileoverview The ONE Progress boundary that materializes a `review.item.changed` v1 event (W4-N; contract
 * `contracts/schema/events/review-item-changed.v1.json`, docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1).
 *
 * Called inside the authoritative `sr_items` write transaction, AFTER the learner's review-item stream sequence was
 * allocated in that same transaction. It builds the final canonical enriched envelope, validates it (generic M9.2
 * strict + concrete v1 + `aggregateId === payload.userId`) and returns it for the SAME-transaction outbox insert. The
 * relay never rebuilds an event from application state.
 *
 * The state handed in comes from the shared row mapping (`review-item-state.ts`), which degrades every value the
 * owner table can hold into the contract domain — so a failure here is a producer bug, never legacy data: the write
 * then rolls back with the allocation and every outbox row.
 *
 * It does NOT use the §R9 self-contained-replacement exception: one event replaces one review item, not the learner's
 * aggregate, so a missing sequence stays a GAP.
 */

import {
  createEnrichedEventEnvelope,
  validateReviewItemChangedEvent,
  REVIEW_ITEM_CHANGED_AGGREGATE_TYPE,
  REVIEW_ITEM_CHANGED_EVENT_TYPE,
  REVIEW_ITEM_CHANGED_V1_EVENT_VERSION,
  type ReviewItemChangedEvent,
  type ReviewItemLiveState,
  type ReviewItemState,
  type ReviewItemTombstone,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";
import { PROGRESS_EVENT_PRODUCER } from "./materialize-study-session-completed.js";

export interface ReviewItemChangedFacts {
  /** The owning learner — the stream key / aggregateId. */
  userId: string;
  /** The item's complete live state after the write, or its tombstone. */
  state: ReviewItemState;
  /** The learner review-item stream sequence allocated for THIS event in the SAME transaction (>= 1). */
  streamSequence: number;
  /** Generated exactly once during the business transaction; never regenerated on a relay retry. */
  eventId: string;
  /** When the write happened, captured ONCE per write. */
  occurredAt: string;
}

/** Copy ONLY the declared field set (an extra property on a row-shaped object can never leak into the event). */
function declaredPayload(s: ReviewItemState): ReviewItemState {
  if (s.deleted) {
    const tombstone: ReviewItemTombstone = { userId: s.userId, reviewItemId: s.reviewItemId, deleted: true };
    return tombstone;
  }
  const live: ReviewItemLiveState = {
    userId: s.userId,
    reviewItemId: s.reviewItemId,
    deleted: false,
    refType: s.refType,
    topicId: s.topicId,
    wrongAnswerId: s.wrongAnswerId,
    currentStep: s.currentStep,
    nextReviewDate: s.nextReviewDate,
    status: s.status,
    lapseCount: s.lapseCount,
  };
  return live;
}

/**
 * Build + validate the final `review.item.changed` v1 event. Throws if it cannot be made strictly valid — the caller's
 * transaction then rolls back.
 */
export function materializeReviewItemChangedV1(
  facts: ReviewItemChangedFacts,
  context: StudySessionEventContext,
): ReviewItemChangedEvent {
  const { correlationId, causationId } = context;
  const traceparent = context.traceparent ?? undefined;
  const tracestate = context.tracestate ?? undefined;
  const payload = declaredPayload(facts.state);

  const envelope = createEnrichedEventEnvelope<ReviewItemState>({
    eventId: facts.eventId,
    type: REVIEW_ITEM_CHANGED_EVENT_TYPE,
    version: REVIEW_ITEM_CHANGED_V1_EVENT_VERSION,
    occurredAt: facts.occurredAt,
    // ONE root operation — the legacy compatibility field is not a second identifier.
    traceId: correlationId,
    producer: PROGRESS_EVENT_PRODUCER,
    payload,
    aggregateType: REVIEW_ITEM_CHANGED_AGGREGATE_TYPE,
    aggregateId: facts.userId,
    aggregateVersion: facts.streamSequence,
    correlationId,
    causationId,
    ...(traceparent !== undefined ? { traceparent } : {}),
    ...(tracestate !== undefined ? { tracestate } : {}),
  });

  if (
    !validateReviewItemChangedEvent(envelope) ||
    envelope.aggregateId !== envelope.payload.userId ||
    envelope.aggregateVersion < 1
  ) {
    throw new Error(
      `materializeReviewItemChangedV1: event failed concrete review.item.changed v1 validation (reviewItemId=${payload.reviewItemId})`,
    );
  }
  return envelope;
}
