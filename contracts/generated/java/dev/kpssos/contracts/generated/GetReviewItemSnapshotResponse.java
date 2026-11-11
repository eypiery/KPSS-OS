/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One page of the learner's authoritative live review items in snapshot order (`nextReviewDate` ascending, then `reviewItemId` ascending), with the review-item stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
public final class GetReviewItemSnapshotResponse {
    // required — The learner this page belongs to (echo of the request).
    private String userId;
    // required — The source watermark W: the learner's review-item stream sequence observed in the same REPEATABLE READ transaction as the page rows. 0 means the stream has not started for this learner (the page rows are the pre-stream authoritative baseline). The tail to attach is every `review.item.changed` event with `aggregateVersion` > W.
    private long streamSequence;
    // required — The live review items of this page in snapshot order, each exactly the live `review.item.changed` payload state (`ReviewItemLiveState`, `deleted: false`). Never a tombstone. Empty for a learner with no review items.
    private java.util.List<ReviewItemLiveState> reviewItems;
    // required, nullable — Opaque cursor for the next page, or `null` on the final page.
    private String nextCursor;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public long getStreamSequence() {
        return streamSequence;
    }

    public void setStreamSequence(long streamSequence) {
        this.streamSequence = streamSequence;
    }

    public java.util.List<ReviewItemLiveState> getReviewItems() {
        return reviewItems;
    }

    public void setReviewItems(java.util.List<ReviewItemLiveState> reviewItems) {
        this.reviewItems = reviewItems;
    }

    public String getNextCursor() {
        return nextCursor;
    }

    public void setNextCursor(String nextCursor) {
        this.nextCursor = nextCursor;
    }
}
