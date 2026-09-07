/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

public final class GetDueReviewsSummaryResponse {
    // required — Number of items due on or before `today`.
    private long dueTodayCount;
    // required — Subset of due items whose nextReviewDate is strictly before `today`.
    private long overdueCount;
    // required — Total active items considered.
    private long totalActiveCount;
    // required — The due items themselves.
    private java.util.List<SrItem> items;

    public long getDueTodayCount() {
        return dueTodayCount;
    }

    public void setDueTodayCount(long dueTodayCount) {
        this.dueTodayCount = dueTodayCount;
    }

    public long getOverdueCount() {
        return overdueCount;
    }

    public void setOverdueCount(long overdueCount) {
        this.overdueCount = overdueCount;
    }

    public long getTotalActiveCount() {
        return totalActiveCount;
    }

    public void setTotalActiveCount(long totalActiveCount) {
        this.totalActiveCount = totalActiveCount;
    }

    public java.util.List<SrItem> getItems() {
        return items;
    }

    public void setItems(java.util.List<SrItem> items) {
        this.items = items;
    }
}
