/**
 * @fileoverview W4-N — replace-at-watermark snapshot attachment for the LearnerHome review-item rows.
 *
 * Builds on the engine's generic `attachSnapshotAtWatermark`: in ONE L4 transaction the learner's existing
 * `learner_home_review_items` rows for the projection version are replaced by the snapshot's live review items, and
 * `projection_checkpoints` is advanced to the snapshot watermark W by the engine itself. Events with `stream_sequence <= W` are
 * afterwards skipped as duplicates by `applyOrderedEvent`; events `> W` are projected (and any buffered tail drained). The rows
 * are written by the projector's own `upsertReviewItem`, so a snapshot item and an event carrying the same state produce
 * identical rows. A snapshot carries live items only: an item deleted before W is simply absent, so replacing the learner's
 * whole state removes it.
 */

import { isReviewItemLiveState, type ReviewItemLiveState } from "@kpss/contracts";
import type postgres from "postgres";
import { attachSnapshotAtWatermark, type AttachOutcome } from "./apply-engine.js";
import { InvalidProjectionInputError } from "./errors.js";
import { isUuid, type ApplyHooks, type BootstrapMode, type L4Transaction, type ProjectionIdentity, type RetryPolicy } from "./model.js";
import { createProgressReviewItemProjector, isStorableReviewItem, upsertReviewItem } from "./progress-review-item-projector.js";

export interface AttachProgressReviewItemSnapshotOptions {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  /** The ordered stream the checkpoint is keyed by; defaults to the user id (the learner stream). */
  readonly sourceStream?: string;
  readonly userId: string;
  readonly bootstrapMode: BootstrapMode;
  /** The source watermark W the whole `reviewItems` batch is consistent with (integer >= 0). */
  readonly watermark: number;
  /** The COMPLETE set of the learner's live review items (empty = the learner has none). */
  readonly reviewItems: readonly ReviewItemLiveState[];
  readonly retry: RetryPolicy;
  readonly asOf?: string | null;
  readonly hooks?: ApplyHooks;
}

function assertSnapshotReviewItems(userId: string, items: readonly ReviewItemLiveState[]): void {
  if (!Array.isArray(items)) throw new InvalidProjectionInputError("snapshot review items must be an array");
  const ids = new Set<string>();
  for (const item of items) {
    if (!isReviewItemLiveState(item)) throw new InvalidProjectionInputError("snapshot review item is not a valid live review item");
    if (item.userId.toLowerCase() !== userId) throw new InvalidProjectionInputError("snapshot review item belongs to another learner");
    if (!isStorableReviewItem(item)) throw new InvalidProjectionInputError("snapshot review item has no storable form");
    const id = item.reviewItemId.toLowerCase();
    if (ids.has(id)) throw new InvalidProjectionInputError("snapshot lists the same review item twice");
    ids.add(id);
  }
}

async function replaceReviewItemState(tx: L4Transaction, projectionVersion: number, userId: string, items: readonly ReviewItemLiveState[]): Promise<void> {
  await tx`DELETE FROM learner_home_review_items WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid`;
  for (const item of items) await upsertReviewItem(tx, projectionVersion, userId, item);
}

export async function attachProgressReviewItemSnapshot(sql: postgres.Sql, o: AttachProgressReviewItemSnapshotOptions): Promise<AttachOutcome> {
  if (!isUuid(o.userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  const userId = o.userId.toLowerCase();
  assertSnapshotReviewItems(userId, o.reviewItems);

  return attachSnapshotAtWatermark(sql, {
    projection: o.projection,
    sourceName: o.sourceName,
    sourceStream: o.sourceStream ?? userId,
    userId,
    bootstrapMode: o.bootstrapMode,
    watermark: o.watermark,
    applySnapshot: (tx) => replaceReviewItemState(tx, o.projection.version, userId, o.reviewItems),
    projector: createProgressReviewItemProjector(o.projection),
    retry: o.retry,
    asOf: o.asOf,
    hooks: o.hooks,
  });
}
