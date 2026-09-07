/**
 * @fileoverview The ONE Progress boundary that materializes a
 * `study.session.completed` v2 event (MIGRATION_ROADMAP §M9.3).
 *
 * Called ONCE inside the authoritative `study_sessions` transaction. It builds
 * the final canonical enriched envelope, validates it twice (generic M9.2
 * strict + concrete v2), and returns it for the SAME-transaction outbox insert.
 * The relay never rebuilds an event from application state — it replays exactly
 * what this function persisted.
 *
 * v2 ONLY. This service never emits `study.session.completed` v1 (that contract
 * models the retired pre-`0051` Core `domain_outbox` trigger).
 */

import {
  createEnrichedEventEnvelope,
  validateStudySessionCompletedV2Event,
  STUDY_SESSION_COMPLETED_EVENT_TYPE,
  STUDY_SESSION_COMPLETED_V2_EVENT_VERSION,
  type StudySessionCompletedV2Event,
  type StudySessionCompletedV2Payload,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";

/** The canonical producer identity for every Progress-emitted event (§C9). */
export const PROGRESS_EVENT_PRODUCER = "kpss-progress-api" as const;
/** The aggregate kind for a study-session fact. */
export const STUDY_SESSION_AGGREGATE_TYPE = "study_session" as const;

export interface StudySessionCompletedFacts {
  /** The persisted `study_sessions.id` (also the aggregateId). */
  studySessionId: string;
  /** Owning learner (verified sub). */
  userId: string;
  /** Canonical `@kpss/curriculum` subject key (e.g. "matematik"). */
  subjectId: string;
  /** Canonical `@kpss/curriculum` topic key (e.g. "paragraf"). NOT NULL in v2. */
  topicId: string;
  /**
   * The event id — generated exactly ONCE during the business transaction and
   * persisted in the outbox envelope. NEVER regenerated on a relay retry.
   */
  eventId: string;
  /**
   * When the fact happened (committing-transaction time), captured ONCE before
   * the outbox insert. NEVER replaced with relay publish time.
   */
  occurredAt: string;
}

/**
 * Build + validate the final `study.session.completed` v2 event. Throws if the
 * event cannot be made strictly valid — the caller's transaction then rolls
 * back and the `study_sessions` row is never committed.
 *
 * Lineage rules (§M9.3, audit gap R3):
 *  - `correlationId` is the root operation identity — established at ingress for
 *    an HTTP request (`ctx.lineage.correlationId`), or minted ONCE by
 *    `createRootStudySessionEventContext()` for a genuine system / direct root.
 *    It is NEVER the business aggregate id and NEVER inferred here.
 *  - `causationId` is whatever the context carries (`null` for a genuine root);
 *    an HTTP request id is never treated as a causal event.
 *  - the legacy `traceId` compatibility field mirrors `correlationId` — ONE
 *    root operation, not two independently minted identifiers.
 *  - trace context is preserved only when genuinely present; never fabricated.
 *
 * `context` is REQUIRED — the caller (or `PostgresProgressRepository`) always
 * establishes a real root before persistence.
 */
export function materializeStudySessionCompletedV2(
  facts: StudySessionCompletedFacts,
  context: StudySessionEventContext,
): StudySessionCompletedV2Event {
  const { correlationId, causationId } = context;
  const traceparent = context.traceparent ?? undefined;
  const tracestate = context.tracestate ?? undefined;

  const payload: StudySessionCompletedV2Payload = {
    studySessionId: facts.studySessionId,
    userId: facts.userId,
    subjectId: facts.subjectId,
    topicId: facts.topicId,
  };

  const envelope = createEnrichedEventEnvelope<StudySessionCompletedV2Payload>({
    eventId: facts.eventId,
    type: STUDY_SESSION_COMPLETED_EVENT_TYPE,
    version: STUDY_SESSION_COMPLETED_V2_EVENT_VERSION,
    occurredAt: facts.occurredAt,
    // ONE root operation — the legacy compatibility field is not a second identifier.
    traceId: correlationId,
    producer: PROGRESS_EVENT_PRODUCER,
    payload,
    aggregateType: STUDY_SESSION_AGGREGATE_TYPE,
    aggregateId: facts.studySessionId,
    correlationId,
    causationId,
    ...(traceparent !== undefined ? { traceparent } : {}),
    ...(tracestate !== undefined ? { tracestate } : {}),
    // aggregateVersion is ABSENT — Progress owns no authoritative monotonic
    // per-aggregate sequence for a study session; never fabricate 0 / 1.
  });

  // Independent concrete-contract gate (Phase 4): strict M9.2 enriched semantics
  // are already asserted by the factory; this re-checks the v2 payload / version
  // / discriminant domain against the resolved v2 schema.
  if (!validateStudySessionCompletedV2Event(envelope)) {
    throw new Error(
      `materializeStudySessionCompletedV2: event failed concrete study.session.completed v2 validation (studySessionId=${facts.studySessionId})`,
    );
  }

  return envelope;
}
