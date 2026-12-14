/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no user selector other than the keyset, no Preparation key, no client identity.
public final class GetHistoricalResultsBaselineRequest {
    // optional — The keyset cursor: return users whose id is strictly greater (PostgreSQL uuid order). Omit for the first page.
    private String afterUserId;
    // required — Users per page, 1..20.
    private long limit;

    public String getAfterUserId() {
        return afterUserId;
    }

    public void setAfterUserId(String afterUserId) {
        this.afterUserId = afterUserId;
    }

    public long getLimit() {
        return limit;
    }

    public void setLimit(long limit) {
        this.limit = limit;
    }
}
