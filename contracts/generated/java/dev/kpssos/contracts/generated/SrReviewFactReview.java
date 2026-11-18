/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The complete `sr_reviews` row of a recorded review, or `null` for a removed one (`change: removed`). `sr_reviews` has no `updated_at`; a review row is never edited in legacy, only inserted or removed.
public final class SrReviewFactReview {
    // required — `sr_reviews.result` (VARCHAR(24) NOT NULL), raw and OPEN (documented: unuttum / kismen / hatirladim).
    private String result;
    // required — `sr_reviews.step_before` (SMALLINT), exact (no ladder CHECK assumed).
    private long stepBefore;
    // required — `sr_reviews.step_after` (SMALLINT), exact (no ladder CHECK assumed).
    private long stepAfter;
    // required — `sr_reviews.reviewed_at`.
    private String reviewedAt;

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
