/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `sr.item.state.changed` payload: the learner, the review item id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`; a cross-learner tombstone rides the foreign learner's stream). Emitted NEXT TO (never instead of) the existing `review.item.changed` v1 fact. `state` is `null` iff `deleted`.
public final class SrItemStateChangedPayload {
    // required — Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
    private String userId;
    // required — The `sr_items` row id.
    private String reviewItemId;
    // required — `false` = `state` is the `sr_items` row's complete state after the write; `true` = the row disappeared (a delete, a cascade or a backup import that replaced the learner's rows) and `state` is `null`.
    private boolean deleted;
    // required
    private SrItemFactState state;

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

    public SrItemFactState getState() {
        return state;
    }

    public void setState(SrItemFactState state) {
        this.state = state;
    }
}
