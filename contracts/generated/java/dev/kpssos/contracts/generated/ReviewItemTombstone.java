/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `review.item.changed` payload after the review item DISAPPEARED (deleted directly, removed by `ON DELETE CASCADE` from its wrong answer, or replaced by a backup import): only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
public final class ReviewItemTombstone {
    // required — Owning learner of the removed review item.
    private String userId;
    // required — The removed `sr_items` row id.
    private String reviewItemId;
    // required — Always `true` for a tombstone.
    private boolean deleted;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getReviewItemId() {
        return reviewItemId;
    }

    public void setReviewItemId(String reviewItemId) {
        this.reviewItemId = reviewItemId;
    }

    public boolean getDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }
}
