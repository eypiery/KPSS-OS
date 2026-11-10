/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One page of the learner's authoritative program days in ascending `date` order, each with all of its tasks, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
public final class GetPlannerDaySnapshotResponse {
    // required — The learner this page belongs to (echo of the request).
    private String userId;
    // required — The source watermark W: the learner's planner stream sequence observed in the same REPEATABLE READ transaction as the page rows. 0 means the stream has not started for this learner (the page rows are the pre-stream authoritative baseline). The tail to attach is every `planner.day.changed` event with `aggregateVersion` > W.
    private long streamSequence;
    // required — The program days of this page, ascending `date`, each exactly the `planner.day.changed` payload state (`PlannerDayState`, tasks included). Empty for a learner with no program days.
    private java.util.List<PlannerDayState> days;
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

    public java.util.List<PlannerDayState> getDays() {
        return days;
    }

    public void setDays(java.util.List<PlannerDayState> days) {
        this.days = days;
    }

    public String getNextCursor() {
        return nextCursor;
    }

    public void setNextCursor(String nextCursor) {
        this.nextCursor = nextCursor;
    }
}
