/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One page of the learner's authoritative insights (all statuses) in snapshot order (`createdAt` descending, then `insightId` ascending), with the insight stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
public final class GetInsightSnapshotResponse {
    // required — The learner this page belongs to (echo of the request).
    private String userId;
    // required — The source watermark W: the learner's insight stream sequence observed in the same REPEATABLE READ transaction as the page rows. 0 means the stream has not started for this learner (the page rows are the pre-stream authoritative baseline). The tail to attach is every `insight.changed` event with `aggregateVersion` > W.
    private long streamSequence;
    // required — The insights of this page in snapshot order, each exactly a live `insight.changed` payload state (`InsightLiveState`, `deleted: false`) — a snapshot never carries a tombstone (a removed insight is simply absent). Empty for a learner with no insights.
    private java.util.List<InsightLiveState> insights;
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

    public java.util.List<InsightLiveState> getInsights() {
        return insights;
    }

    public void setInsights(java.util.List<InsightLiveState> insights) {
        this.insights = insights;
    }

    public String getNextCursor() {
        return nextCursor;
    }

    public void setNextCursor(String nextCursor) {
        this.nextCursor = nextCursor;
    }
}
