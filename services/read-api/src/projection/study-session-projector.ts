/**
 * @fileoverview W4-I — the in-transaction OrderedProjector for `study.session.changed` v1.
 *
 * The event schema is NOT redefined here: the envelope is validated with the canonical
 * `validateStudySessionChangedEvent` from `@kpss/contracts`. The effect is written through the
 * engine's own L4 transaction into `learner_home_study_sessions`, keyed by
 * (projection_version, user_id, session_id). There is NO watermark column and NO checkpoint
 * here: monotonic watermark, gap buffering and idempotence belong to `applyOrderedEvent` and
 * `projection_checkpoints`.
 *
 * Mapping choices the contract does not fix: `duration_seconds = durationMin * 60`;
 * `completed_at` = the study date at 00:00 UTC. A `deleted` event removes the row.
 */

import { validateStudySessionChangedEvent } from "@kpss/contracts";
import { PoisonEventError } from "./errors.js";
import type { L4Transaction, OrderedProjector, OrderedStreamEvent, ProjectionIdentity } from "./model.js";

/** Case-insensitive UUID equality (a buffered event's id is rebuilt lowercase from a PG uuid). */
function sameUuid(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function createStudySessionProjector(projection: Pick<ProjectionIdentity, "version">): OrderedProjector {
  const projectionVersion = projection.version;

  return {
    async applyEvent(tx: L4Transaction, event: OrderedStreamEvent): Promise<void> {
      const envelope = event.envelope;
      if (!validateStudySessionChangedEvent(envelope)) {
        throw new PoisonEventError("STUDY_SESSION_INVALID_ENVELOPE", "not a valid study.session.changed v1 event");
      }
      const { payload } = envelope;
      if (
        event.userId === null ||
        !sameUuid(payload.userId, event.userId) ||
        !sameUuid(envelope.aggregateId, event.userId) ||
        !sameUuid(envelope.eventId, event.eventId) ||
        envelope.aggregateVersion !== event.sequence
      ) {
        throw new PoisonEventError("STUDY_SESSION_EVENT_MISMATCH", "envelope does not match the ordered stream event");
      }

      const userId = payload.userId.toLowerCase();
      const sessionId = payload.studySessionId.toLowerCase();

      if (payload.deleted) {
        await tx`
          DELETE FROM learner_home_study_sessions
          WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid AND session_id = ${sessionId}::uuid
        `;
        return;
      }

      const durationSeconds = payload.durationMin === null ? null : payload.durationMin * 60;
      await tx`
        INSERT INTO learner_home_study_sessions (
          projection_version, user_id, session_id, topic_id, subject_id,
          correct_count, wrong_count, blank_count, duration_seconds, completed_at
        ) VALUES (
          ${projectionVersion}, ${userId}::uuid, ${sessionId}::uuid, ${payload.topicId}, ${payload.subjectId},
          ${payload.correct}, ${payload.wrong}, ${payload.blank}, ${durationSeconds}, ${`${payload.date}T00:00:00.000Z`}::timestamptz
        )
        ON CONFLICT (projection_version, user_id, session_id) DO UPDATE SET
          topic_id = EXCLUDED.topic_id,
          subject_id = EXCLUDED.subject_id,
          correct_count = EXCLUDED.correct_count,
          wrong_count = EXCLUDED.wrong_count,
          blank_count = EXCLUDED.blank_count,
          duration_seconds = EXCLUDED.duration_seconds,
          completed_at = EXCLUDED.completed_at,
          updated_at = now()
      `;
    },
  };
}
