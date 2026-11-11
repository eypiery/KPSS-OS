/**
 * @fileoverview W4-N — the in-transaction OrderedProjector for `review.item.changed` v1
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1 / §3).
 *
 * The event schema is NOT redefined here: the envelope is validated with the canonical strict `validateReviewItemChangedEvent`
 * from `@kpss/contracts` (closed live state / closed tombstone). Each event carries the COMPLETE state of one review item — or
 * its tombstone — so its effect is a REPLACEMENT of that item: a live state upserts the item's row, a tombstone deletes it. All
 * through the engine's own L4 transaction. There is NO watermark column and NO checkpoint here: ordering, gap buffering and
 * idempotence belong to `applyOrderedEvent` and `projection_checkpoints`.
 *
 * Mapping choices the contract does not fix: `next_review_date` is the owner's date as a SQL date, `ref_type` / `status` the
 * owner's strings verbatim (bounded, NOT closed enums: a value the dashboard does not know is kept, never refused), `topic_id`
 * verbatim (NULL stays NULL, an empty string stays empty). A tombstone for an item this store does not hold is a no-op (the
 * snapshot may not have listed it, or an earlier event never created it). An item whose date has year 0000, or a string
 * holding U+0000, is contract-valid text with no PostgreSQL value; no owner can emit one (the owner's own columns cannot hold
 * it), so it is poison, never a retry.
 */

import { validateReviewItemChangedEvent, type ReviewItemLiveState } from "@kpss/contracts";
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

/** True iff every field of the item has a PostgreSQL value (year 0000 is valid wire text but not a SQL date). */
export function isStorableReviewItem(item: ReviewItemLiveState): boolean {
  return !item.nextReviewDate.startsWith("0000-") && storableText(item.refType) && storableText(item.status) && storableText(item.topicId);
}

/**
 * Writes ONE live review item's complete state for `userId` at `projectionVersion` through `tx` (an upsert). Shared by the
 * projector and the snapshot attachment so both write identical rows.
 */
export async function upsertReviewItem(tx: L4Transaction, projectionVersion: number, userId: string, item: ReviewItemLiveState): Promise<void> {
  await tx`
    INSERT INTO learner_home_review_items (
      projection_version, user_id, review_item_id, ref_type, topic_id, wrong_answer_id,
      current_step, next_review_date, status, lapse_count
    ) VALUES (
      ${projectionVersion}, ${userId}::uuid, ${item.reviewItemId.toLowerCase()}::uuid, ${item.refType}, ${item.topicId},
      ${item.wrongAnswerId === null ? null : item.wrongAnswerId.toLowerCase()}::uuid,
      ${item.currentStep}, ${item.nextReviewDate}::date, ${item.status}, ${item.lapseCount}
    )
    ON CONFLICT (projection_version, user_id, review_item_id) DO UPDATE SET
      ref_type = EXCLUDED.ref_type,
      topic_id = EXCLUDED.topic_id,
      wrong_answer_id = EXCLUDED.wrong_answer_id,
      current_step = EXCLUDED.current_step,
      next_review_date = EXCLUDED.next_review_date,
      status = EXCLUDED.status,
      lapse_count = EXCLUDED.lapse_count,
      updated_at = now()
  `;
}

/** Removes ONE review item of `userId` at `projectionVersion` — the effect of a tombstone. */
export async function deleteReviewItem(tx: L4Transaction, projectionVersion: number, userId: string, reviewItemId: string): Promise<void> {
  await tx`
    DELETE FROM learner_home_review_items
    WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid AND review_item_id = ${reviewItemId.toLowerCase()}::uuid
  `;
}

export function createProgressReviewItemProjector(projection: Pick<ProjectionIdentity, "version">): OrderedProjector {
  const projectionVersion = projection.version;

  return {
    async applyEvent(tx: L4Transaction, event: OrderedStreamEvent): Promise<void> {
      const envelope = event.envelope;
      if (!validateReviewItemChangedEvent(envelope)) {
        throw new PoisonEventError("REVIEW_ITEM_INVALID_ENVELOPE", "not a valid review.item.changed v1 event");
      }
      const { payload } = envelope;
      if (
        event.userId === null ||
        !sameUuid(payload.userId, event.userId) ||
        !sameUuid(envelope.aggregateId, event.userId) ||
        !sameUuid(envelope.eventId, event.eventId) ||
        envelope.aggregateVersion !== event.sequence
      ) {
        throw new PoisonEventError("REVIEW_ITEM_EVENT_MISMATCH", "envelope does not match the ordered stream event");
      }
      const userId = payload.userId.toLowerCase();
      if (payload.deleted) {
        await deleteReviewItem(tx, projectionVersion, userId, payload.reviewItemId);
        return;
      }
      if (!isStorableReviewItem(payload)) {
        throw new PoisonEventError("REVIEW_ITEM_UNSTORABLE_VALUE", "a review item value has no storable form");
      }
      await upsertReviewItem(tx, projectionVersion, userId, payload);
    },
  };
}
