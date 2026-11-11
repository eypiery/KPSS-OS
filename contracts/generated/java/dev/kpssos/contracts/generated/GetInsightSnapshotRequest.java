/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner whose insight source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
public final class GetInsightSnapshotRequest {
    // required — The learner whose insights are snapshotted (the stream key). Strict UUID.
    private String userId;
    // optional — Opaque continuation cursor returned as `nextCursor` by the previous page for the SAME learner. Omit for the first page. Callers must not parse or construct it.
    private String cursor;
    // optional — Maximum insights in this page. 1–100 (an insight carries up to 2200 code points of display text); when omitted the maximum (100) applies.
    private Long limit;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getCursor() {
        return cursor;
    }

    public void setCursor(String cursor) {
        this.cursor = cursor;
    }

    public Long getLimit() {
        return limit;
    }

    public void setLimit(Long limit) {
        this.limit = limit;
    }
}
