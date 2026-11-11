/**
 * @fileoverview The ONE Analytics boundary that materializes an `insight.changed` v1 event (W4-N; contract
 * `contracts/schema/events/insight-changed.v1.json`, docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2). Mirrors the
 * Exams `materialize-exam-changed.ts` (W4-M) and the Planner `materialize-planner-day-changed.ts` (W4-L).
 *
 * Called inside the authoritative insight write transaction, AFTER the learner insight stream sequences were allocated
 * in that same transaction. It builds the final canonical enriched envelope from an insight state read inside that
 * transaction (the state AFTER the write, already degraded to the contract bounds by `insight-state.ts`) or from a
 * TOMBSTONE for an insight the write removed (W4-N §6), validates it
 * (generic M9.2 strict + concrete v1 + `aggregateId === payload.userId`) and returns it for the SAME-transaction outbox
 * insert. Any failure throws, so the caller's transaction — the write, the sequence allocation and every outbox row —
 * rolls back. The relay never rebuilds an event from application state.
 *
 * The event is the COMPLETE state (or the tombstone) of ONE insight on the learner's ordered stream: `aggregateType` `learner_insights`,
 * `aggregateId` = the learner's user id, `aggregateVersion` = the learner insight stream sequence (>= 1,
 * producer-owned, never fabricated). It does NOT use the §R9 self-contained-replacement exception: a missing sequence
 * stays a GAP.
 */

import {
  createEnrichedEventEnvelope,
  validateInsightChangedEvent,
  INSIGHT_CHANGED_AGGREGATE_TYPE,
  INSIGHT_CHANGED_EVENT_TYPE,
  INSIGHT_CHANGED_PRODUCER,
  INSIGHT_CHANGED_V1_EVENT_VERSION,
  type InsightChangedEvent,
  type InsightState,
} from "@kpss/contracts";
import type { AnalyticsEventContext } from "./event-write-context.js";

export interface InsightChangedFacts {
  /** Owning learner — also the stream key / aggregateId. */
  userId: string;
  /** The learner insight stream sequence allocated for THIS event in the SAME transaction (>= 1). */
  streamSequence: number;
  /** Generated exactly once during the business transaction; never regenerated on a relay retry. */
  eventId: string;
  /** When the change happened, captured ONCE per write before the outbox inserts. */
  occurredAt: string;
}

/** Copy ONLY the declared payload field set of the live state / the tombstone (nothing else can leak). */
function wirePayload(state: InsightState): InsightState {
  if (state.deleted) return { userId: state.userId, insightId: state.insightId, deleted: true };
  return {
    userId: state.userId,
    insightId: state.insightId,
    deleted: false,
    type: state.type,
    severity: state.severity,
    status: state.status,
    title: state.title,
    body: state.body,
    subjectId: state.subjectId,
    topicId: state.topicId,
    createdAt: state.createdAt,
  };
}

/** Build + validate the `insight.changed` v1 envelope from an already-read insight state. Throws if it cannot be made strictly valid. */
export function buildInsightChangedV1(
  facts: InsightChangedFacts,
  state: InsightState,
  context: AnalyticsEventContext,
): InsightChangedEvent {
  const { correlationId, causationId } = context;
  const traceparent = context.traceparent ?? undefined;
  const tracestate = context.tracestate ?? undefined;

  const envelope = createEnrichedEventEnvelope<InsightState>({
    eventId: facts.eventId,
    type: INSIGHT_CHANGED_EVENT_TYPE,
    version: INSIGHT_CHANGED_V1_EVENT_VERSION,
    occurredAt: facts.occurredAt,
    // ONE root operation — the legacy compatibility field is not a second identifier.
    traceId: correlationId,
    producer: INSIGHT_CHANGED_PRODUCER,
    payload: wirePayload(state),
    aggregateType: INSIGHT_CHANGED_AGGREGATE_TYPE,
    aggregateId: facts.userId,
    aggregateVersion: facts.streamSequence,
    correlationId,
    causationId,
    ...(traceparent !== undefined ? { traceparent } : {}),
    ...(tracestate !== undefined ? { tracestate } : {}),
  });

  if (
    !validateInsightChangedEvent(envelope) ||
    envelope.aggregateId !== envelope.payload.userId ||
    envelope.aggregateVersion < 1
  ) {
    throw new Error(
      `materializeInsightChangedV1: event failed concrete insight.changed v1 validation (insightId=${state.insightId})`,
    );
  }
  return envelope;
}
