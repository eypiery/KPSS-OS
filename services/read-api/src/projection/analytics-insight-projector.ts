/**
 * @fileoverview W4-N — the in-transaction OrderedProjector for `insight.changed` v1
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2 / §3).
 *
 * The event schema is NOT redefined here: the envelope is validated with the canonical strict `validateInsightChangedEvent`
 * from `@kpss/contracts` (a closed live state or a closed tombstone). A live event carries the COMPLETE state of one insight, so
 * its effect is a REPLACEMENT of that insight's row (an upsert); a TOMBSTONE (W4-N §6 — a backup import removed the insight)
 * DELETES that insight's row — exactly as the W4-M exam projector — through the engine's own L4 transaction. There is NO
 * watermark column and NO checkpoint here: ordering, gap buffering and idempotence belong to `applyOrderedEvent` and
 * `projection_checkpoints`.
 *
 * Mapping choices the contract does not fix: `insight_created_at` is the owner's `createdAt` as a timestamptz (microsecond
 * precision, exactly the wire's), the display text and keys are stored verbatim (the producer already bounded them on the wire).
 * An insight whose `createdAt` has year 0000, or a string holding U+0000, is contract-valid text with no PostgreSQL value; no
 * owner can emit one (the owner's own columns cannot hold it), so it is poison, never a retry.
 */

import { validateInsightChangedEvent, type InsightLiveState } from "@kpss/contracts";
import { PoisonEventError } from "./errors.js";
import type { L4Transaction, OrderedProjector, OrderedStreamEvent, ProjectionIdentity } from "./model.js";

/** Case-insensitive UUID equality (a buffered event's id is rebuilt lowercase from a PG uuid). */
function sameUuid(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** True iff `value` holds no U+0000 (which a PostgreSQL text value cannot hold). */
function storableText(value: string | null): boolean {
  return value === null || !value.includes("\u0000");
}

/** True iff every field of the insight has a PostgreSQL value (year 0000 is valid wire text but not a SQL timestamp). */
export function isStorableInsight(insight: InsightLiveState): boolean {
  return (
    !insight.createdAt.startsWith("0000-") &&
    storableText(insight.title) &&
    storableText(insight.body) &&
    storableText(insight.subjectId) &&
    storableText(insight.topicId)
  );
}

/**
 * Writes ONE insight's complete state for `userId` at `projectionVersion` through `tx` (an upsert). Shared by the projector and
 * the snapshot attachment so both write identical rows.
 */
export async function upsertInsight(tx: L4Transaction, projectionVersion: number, userId: string, insight: InsightLiveState): Promise<void> {
  await tx`
    INSERT INTO learner_home_insights (
      projection_version, user_id, insight_id, insight_type, severity, status, title, body,
      subject_id, topic_id, insight_created_at
    ) VALUES (
      ${projectionVersion}, ${userId}::uuid, ${insight.insightId.toLowerCase()}::uuid, ${insight.type}, ${insight.severity}, ${insight.status},
      ${insight.title}, ${insight.body}, ${insight.subjectId}, ${insight.topicId}, ${insight.createdAt}::timestamptz
    )
    ON CONFLICT (projection_version, user_id, insight_id) DO UPDATE SET
      insight_type = EXCLUDED.insight_type,
      severity = EXCLUDED.severity,
      status = EXCLUDED.status,
      title = EXCLUDED.title,
      body = EXCLUDED.body,
      subject_id = EXCLUDED.subject_id,
      topic_id = EXCLUDED.topic_id,
      insight_created_at = EXCLUDED.insight_created_at,
      updated_at = now()
  `;
}

/** Removes ONE insight of `userId` at `projectionVersion` — the effect of a tombstone (a no-op when the row is absent). */
export async function deleteInsight(tx: L4Transaction, projectionVersion: number, userId: string, insightId: string): Promise<void> {
  await tx`
    DELETE FROM learner_home_insights
    WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid AND insight_id = ${insightId.toLowerCase()}::uuid
  `;
}

export function createAnalyticsInsightProjector(projection: Pick<ProjectionIdentity, "version">): OrderedProjector {
  const projectionVersion = projection.version;

  return {
    async applyEvent(tx: L4Transaction, event: OrderedStreamEvent): Promise<void> {
      const envelope = event.envelope;
      if (!validateInsightChangedEvent(envelope)) {
        throw new PoisonEventError("INSIGHT_INVALID_ENVELOPE", "not a valid insight.changed v1 event");
      }
      const { payload } = envelope;
      if (
        event.userId === null ||
        !sameUuid(payload.userId, event.userId) ||
        !sameUuid(envelope.aggregateId, event.userId) ||
        !sameUuid(envelope.eventId, event.eventId) ||
        envelope.aggregateVersion !== event.sequence
      ) {
        throw new PoisonEventError("INSIGHT_EVENT_MISMATCH", "envelope does not match the ordered stream event");
      }
      const userId = payload.userId.toLowerCase();
      if (payload.deleted) {
        await deleteInsight(tx, projectionVersion, userId, payload.insightId);
        return;
      }
      if (!isStorableInsight(payload)) {
        throw new PoisonEventError("INSIGHT_UNSTORABLE_VALUE", "an insight value has no storable form");
      }
      await upsertInsight(tx, projectionVersion, userId, payload);
    },
  };
}
