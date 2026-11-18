/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `sr.review.recorded` payload: the learner, the review row id, its review item and either the recorded review (`change: recorded`) or `review: null` (`change: removed`: a cascade from its review item or wrong answer, or a backup import). `review` is `null` iff `change` is `removed` (if/then/else below).
public final class SrReviewRecordedPayload {
    // required — Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
    private String userId;
    // required — The `sr_reviews` row id.
    private String srReviewId;
    // required — `sr_reviews.sr_item_id`: the review item the review belongs to.
    private String reviewItemId;
    // required
    private SrReviewRecordedChange change;
    // required
    private SrReviewFactReview review;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getSrReviewId() {
        return srReviewId;
    }

    public void setSrReviewId(String srReviewId) {
        this.srReviewId = srReviewId;
    }

    public String getReviewItemId() {
        return reviewItemId;
    }

    public void setReviewItemId(String reviewItemId) {
        this.reviewItemId = reviewItemId;
    }

    public SrReviewRecordedChange getChange() {
        return change;
    }

    public void setChange(SrReviewRecordedChange change) {
        this.change = change;
    }

    public SrReviewFactReview getReview() {
        return review;
    }

    public void setReview(SrReviewFactReview review) {
        this.review = review;
    }
}
