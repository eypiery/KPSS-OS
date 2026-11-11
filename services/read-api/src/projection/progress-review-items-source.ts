/**
 * @fileoverview W4-N — the production ordered-source binding for the Progress `review.item.changed` v1 stream
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1 / §3).
 *
 * One stream per learner (`aggregateId` = the learner, as the Progress producer guarantees; separate from the learner's
 * study-session stream), producer-assigned gapless sequence (`aggregateVersion`), and SNAPSHOT_REQUIRED: a learner's first
 * review-item event never projects on its own — it buffers until the historical bootstrap attaches the learner's review-item
 * snapshot, then the buffered tail drains in order (§R9 / §R10).
 */

import { REVIEW_ITEM_CHANGED_EVENT_TYPE, REVIEW_ITEM_CHANGED_V1_CONTRACT_MAJOR } from "@kpss/contracts";
import { defineOrderedSourceBinding, type OrderedSourceBinding } from "./ordered-source.js";

/** The L4 source name of the Progress review-item stream (also the checkpoint key's `source_name`). */
export const PROGRESS_REVIEW_ITEMS_SOURCE_NAME = "progress.review_items";

/** The trusted owner is the producer-validated `payload.userId` (live and tombstone alike); anything else is unroutable. */
function payloadUserId(envelope: Record<string, unknown>): string | null {
  const payload = envelope.payload as { userId?: unknown } | undefined;
  return typeof payload?.userId === "string" ? payload.userId : null;
}

export function progressReviewItemsSourceBinding(): OrderedSourceBinding {
  return defineOrderedSourceBinding({
    sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
    orderingModel: "PRODUCER_SEQUENCE",
    subscription: { eventType: REVIEW_ITEM_CHANGED_EVENT_TYPE, contractMajor: REVIEW_ITEM_CHANGED_V1_CONTRACT_MAJOR },
    bootstrapMode: "SNAPSHOT_REQUIRED",
    userIdOf: payloadUserId,
  });
}
