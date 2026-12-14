/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One baseline page: users in strictly ascending user id order (at most `limit`), each with the full exam set and watermark, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page (the last user's id) or `null` on the last page.
public final class GetHistoricalResultsBaselineResponse {
    // required — The page's users, strictly ascending by user id, at most the request `limit` (<= 20). Ordering and the cursor rule are cross-element rules the producer guarantees and a consumer checks (`hasHistoricalResultsBaselinePageOrder`).
    private java.util.List<HistoricalBaselineUser> users;
    // required, nullable — The keyset cursor for the next page (the last user's id), or `null` when this is the last page.
    private String nextAfterUserId;

    public java.util.List<HistoricalBaselineUser> getUsers() {
        return users;
    }

    public void setUsers(java.util.List<HistoricalBaselineUser> users) {
        this.users = users;
    }

    public String getNextAfterUserId() {
        return nextAfterUserId;
    }

    public void setNextAfterUserId(String nextAfterUserId) {
        this.nextAfterUserId = nextAfterUserId;
    }
}
