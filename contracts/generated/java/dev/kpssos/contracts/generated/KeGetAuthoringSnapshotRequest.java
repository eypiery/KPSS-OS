/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The page position. First page: omit `watermark` and `cursor` — the exporter fixes W and returns it. Every following page: pass the `watermark` of the first page AND the previous page's `nextCursor`. A `cursor` without a `watermark`, or a cursor issued for another watermark, is `INVALID_CURSOR`; a watermark the source can no longer serve consistently is `SNAPSHOT_STALE` (restart from the first page).
public final class KeGetAuthoringSnapshotRequest {
    // optional — The snapshot watermark W returned by the first page.
    private Long watermark;
    // optional — Opaque continuation token from the previous page's `nextCursor`.
    private String cursor;
    // optional — Maximum rows in this page; 1–1000, default 1000. A page never mixes two tables.
    private Long limit;

    public Long getWatermark() {
        return watermark;
    }

    public void setWatermark(Long watermark) {
        this.watermark = watermark;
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
