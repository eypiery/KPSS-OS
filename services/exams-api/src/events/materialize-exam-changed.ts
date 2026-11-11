/**
 * @fileoverview The ONE Exams boundary that materializes an `assessment.exam.changed` v1 event (W4-M; contract
 * `contracts/schema/events/assessment-exam-changed.v1.json`, docs/architecture/W4M_ASSESSMENT_SOURCE.md §2.1/§3).
 * Mirrors the Planner `materialize-planner-day-changed.ts` (W4-L).
 *
 * Called inside the authoritative exams write transaction, AFTER the learner exams stream sequences were allocated in
 * that same transaction. It builds the final canonical enriched envelope from an exam state read inside that
 * transaction (the state AFTER the write) — or a tombstone after a delete — validates it (generic M9.2 strict +
 * concrete v1 + `aggregateId === payload.userId`) and returns it for the SAME-transaction outbox insert. Any failure
 * throws, so the caller's transaction — the write, the sequence allocation and every outbox row — rolls back. The relay
 * never rebuilds an event from application state.
 *
 * The event is the COMPLETE state of ONE practice exam on the learner's ordered stream: `aggregateType`
 * `learner_exams`, `aggregateId` = the learner's user id, `aggregateVersion` = the learner exams stream sequence (>= 1,
 * producer-owned, never fabricated). It does NOT use the §R9 self-contained-replacement exception: a missing sequence
 * stays a GAP.
 */

import {
  createEnrichedEventEnvelope,
  validateAssessmentExamChangedEvent,
  ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
  ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
  ASSESSMENT_EXAM_CHANGED_PRODUCER,
  ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION,
  type AssessmentExamChangedEvent,
  type AssessmentExamState,
} from "@kpss/contracts";
import type { ExamsEventContext } from "./event-write-context.js";

export interface ExamChangedFacts {
  /** Owning learner — also the stream key / aggregateId. */
  userId: string;
  /** The learner exams stream sequence allocated for THIS event in the SAME transaction (>= 1). */
  streamSequence: number;
  /** Generated exactly once during the business transaction; never regenerated on a relay retry. */
  eventId: string;
  /** When the change happened, captured ONCE per write before the outbox inserts. */
  occurredAt: string;
}

/** Copy ONLY the declared payload field set of the live state or the tombstone (nothing else can leak). */
function wirePayload(state: AssessmentExamState): AssessmentExamState {
  if (state.deleted) {
    return { userId: state.userId, examId: state.examId, deleted: true };
  }
  return {
    userId: state.userId,
    examId: state.examId,
    deleted: false,
    date: state.date,
    createdAt: state.createdAt,
    type: state.type,
    totalQuestions: state.totalQuestions,
    subjectResults: state.subjectResults.map((s) => ({
      subjectId: s.subjectId,
      correct: s.correct,
      wrong: s.wrong,
      blank: s.blank,
      net: s.net,
    })),
  };
}

/**
 * Build + validate the `assessment.exam.changed` v1 envelope from an already-read exam state (or a tombstone). Throws
 * if it cannot be made strictly valid.
 */
export function buildExamChangedV1(
  facts: ExamChangedFacts,
  state: AssessmentExamState,
  context: ExamsEventContext,
): AssessmentExamChangedEvent {
  const { correlationId, causationId } = context;
  const traceparent = context.traceparent ?? undefined;
  const tracestate = context.tracestate ?? undefined;

  const envelope = createEnrichedEventEnvelope<AssessmentExamState>({
    eventId: facts.eventId,
    type: ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
    version: ASSESSMENT_EXAM_CHANGED_V1_EVENT_VERSION,
    occurredAt: facts.occurredAt,
    // ONE root operation — the legacy compatibility field is not a second identifier.
    traceId: correlationId,
    producer: ASSESSMENT_EXAM_CHANGED_PRODUCER,
    payload: wirePayload(state),
    aggregateType: ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
    aggregateId: facts.userId,
    aggregateVersion: facts.streamSequence,
    correlationId,
    causationId,
    ...(traceparent !== undefined ? { traceparent } : {}),
    ...(tracestate !== undefined ? { tracestate } : {}),
  });

  if (
    !validateAssessmentExamChangedEvent(envelope) ||
    envelope.aggregateId !== envelope.payload.userId ||
    envelope.aggregateVersion < 1
  ) {
    throw new Error(
      `materializeExamChangedV1: event failed concrete assessment.exam.changed v1 validation (examId=${state.examId})`,
    );
  }
  return envelope;
}
