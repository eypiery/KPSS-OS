/**
 * @fileoverview The ONE Progress boundary that materializes a
 * `study.session.changed` v1 event (W4-A; contract
 * `contracts/schema/events/study-session-changed.v1.json`).
 *
 * Called inside the authoritative `study_sessions` transaction, AFTER the learner
 * stream sequence was allocated in that same transaction. It builds the final
 * canonical enriched envelope, validates it (generic M9.2 strict + concrete v1 +
 * `aggregateId === payload.userId`) and returns it for the SAME-transaction outbox
 * insert. The relay never rebuilds an event from application state.
 *
 * The event is the STATE-AFTER fact of ONE study session on the learner's ordered
 * stream: `aggregateType` `learner_study_sessions`, `aggregateId` = the learner's
 * user id, `aggregateVersion` = the learner stream sequence (>= 1, producer-owned,
 * never fabricated). It is NOT `study.session.completed` — that occurrence fact is
 * unchanged and is emitted separately, and only by a create.
 *
 * It does NOT use the §R9 self-contained-replacement exception: it replaces one
 * session, not the learner's aggregate, so a missing sequence stays a GAP.
 */

import {
  createEnrichedEventEnvelope,
  validateStudySessionChangedEvent,
  STUDY_SESSION_CHANGED_AGGREGATE_TYPE,
  STUDY_SESSION_CHANGED_EVENT_TYPE,
  STUDY_SESSION_CHANGED_V1_EVENT_VERSION,
  type StudySessionChangedEvent,
  type StudySessionChangedPayload,
  type StudySessionProjectionState,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";
import { PROGRESS_EVENT_PRODUCER } from "./materialize-study-session-completed.js";

export interface StudySessionChangedFacts {
  /** Owning learner (verified sub) — also the stream key / aggregateId. */
  userId: string;
  /**
   * The declared projection state: the state AFTER the mutation, or — when
   * `deleted` — the session's LAST state immediately before the removal.
   */
  state: StudySessionProjectionState;
  /** `true` iff the mutation removed the session. */
  deleted: boolean;
  /** The learner stream sequence allocated for THIS event in the SAME transaction (>= 1). */
  streamSequence: number;
  /** Generated exactly once during the business transaction; never regenerated on a relay retry. */
  eventId: string;
  /** When the fact happened, captured ONCE before the outbox insert. */
  occurredAt: string;
}

/**
 * Build + validate the final `study.session.changed` v1 event. Throws if it cannot
 * be made strictly valid — the caller's transaction then rolls back, so neither the
 * mutation, the sequence allocation nor any outbox row is committed.
 *
 * Only the declared payload field set is ever copied from `facts.state` (an extra
 * property on a row-shaped object — a task link, a free-text source — can never
 * leak into the event).
 */
export function materializeStudySessionChangedV1(
  facts: StudySessionChangedFacts,
  context: StudySessionEventContext,
): StudySessionChangedEvent {
  const { correlationId, causationId } = context;
  const traceparent = context.traceparent ?? undefined;
  const tracestate = context.tracestate ?? undefined;
  const s = facts.state;

  const payload: StudySessionChangedPayload = {
    userId: facts.userId,
    studySessionId: s.studySessionId,
    deleted: facts.deleted,
    date: s.date,
    subjectId: s.subjectId,
    topicId: s.topicId,
    questionCount: s.questionCount,
    correct: s.correct,
    wrong: s.wrong,
    blank: s.blank,
    durationMin: s.durationMin,
  };

  const envelope = createEnrichedEventEnvelope<StudySessionChangedPayload>({
    eventId: facts.eventId,
    type: STUDY_SESSION_CHANGED_EVENT_TYPE,
    version: STUDY_SESSION_CHANGED_V1_EVENT_VERSION,
    occurredAt: facts.occurredAt,
    // ONE root operation — the legacy compatibility field is not a second identifier.
    traceId: correlationId,
    producer: PROGRESS_EVENT_PRODUCER,
    payload,
    aggregateType: STUDY_SESSION_CHANGED_AGGREGATE_TYPE,
    aggregateId: facts.userId,
    aggregateVersion: facts.streamSequence,
    correlationId,
    causationId,
    ...(traceparent !== undefined ? { traceparent } : {}),
    ...(tracestate !== undefined ? { tracestate } : {}),
  });

  if (
    !validateStudySessionChangedEvent(envelope) ||
    envelope.aggregateId !== envelope.payload.userId ||
    envelope.aggregateVersion < 1
  ) {
    throw new Error(
      `materializeStudySessionChangedV1: event failed concrete study.session.changed v1 validation (studySessionId=${s.studySessionId})`,
    );
  }
  return envelope;
}
