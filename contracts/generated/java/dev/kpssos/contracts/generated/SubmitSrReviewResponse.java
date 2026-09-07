/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

public final class SubmitSrReviewResponse {
    // required — RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
    private String srItemId;
    // required — Ladder step (in days) before this review. 0 for a brand-new item.
    private long stepBefore;
    // required
    private long stepAfter;
    // required
    private SrStatusAfterReview statusAfter;
    // required — ISO-8601 calendar date, e.g. 2026-09-07.
    private String nextReviewDate;

    public String getSrItemId() {
        return srItemId;
    }

    public void setSrItemId(String srItemId) {
        this.srItemId = srItemId;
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

    public SrStatusAfterReview getStatusAfter() {
        return statusAfter;
    }

    public void setStatusAfter(SrStatusAfterReview statusAfter) {
        this.statusAfter = statusAfter;
    }

    public String getNextReviewDate() {
        return nextReviewDate;
    }

    public void setNextReviewDate(String nextReviewDate) {
        this.nextReviewDate = nextReviewDate;
    }
}
