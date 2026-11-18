/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `sr_reviews` row: every column in its T22 type.
public final class LearningBaselineSrReview {
    // required — `sr_reviews.id`.
    private String srReviewId;
    // required — `sr_reviews.sr_item_id`.
    private String reviewItemId;
    // required — `sr_reviews.result`, raw and open.
    private String result;
    // required — `sr_reviews.step_before`.
    private long stepBefore;
    // required — `sr_reviews.step_after`.
    private long stepAfter;
    // required — `sr_reviews.reviewed_at`.
    private String reviewedAt;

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

    public String getResult() {
        return result;
    }

    public void setResult(String result) {
        this.result = result;
    }

    public long getStepBefore() {
        return stepBefore;
    }

    public void setStepBefore(long stepBefore) {
        this.stepBefore = stepBefore;
    }

    public long getStepAfter() {
        return stepAfter;
    }

    public void setStepAfter(long stepAfter) {
        this.stepAfter = stepAfter;
    }

    public String getReviewedAt() {
        return reviewedAt;
    }

    public void setReviewedAt(String reviewedAt) {
        this.reviewedAt = reviewedAt;
    }
}
