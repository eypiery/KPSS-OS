/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The COMPLETE projection-relevant authoritative state of ONE live spaced-repetition review item of a learner AFTER a committed write. It is the live `review.item.changed` payload and, unchanged, one `progress.getReviewItemSnapshot` item. CLOSED (`additionalProperties: false`): deliberately NOT carried — `created_at`, `updated_at`, the review history (`sr_reviews`), any wrong-answer content, any other column and any Preparation data. Legacy owner values the contract cannot represent are degraded by the producer, never by failing the write: an empty `ref_type` / `status` travels as a placeholder, a negative `lapse_count` as 0, and an item whose `next_review_date` has no `YYYY-MM-DD` form is left out.
public final class ReviewItemLiveState {
    // required — Owning learner (`sr_items.user_id`).
    private String userId;
    // required — The `progress-api` `sr_items` row id.
    private String reviewItemId;
    // required — Always `false` for a live state.
    private boolean deleted;
    // required — What the item tracks (`sr_items.ref_type`, VARCHAR(24)), 1–24 characters (Unicode code points); the owner's string, not a closed enum.
    private String refType;
    // required, nullable — Canonical `@kpss/curriculum` topic key (`sr_items.topic_id`, VARCHAR(128)), or `null` when the item has no topic.
    private String topicId;
    // required, nullable — The wrong answer the item tracks (`sr_items.wrong_answer_id`, UUID), or `null`.
    private String wrongAnswerId;
    // required
    private long currentStep;
    // required — The date the item is next due (`sr_items.next_review_date`), `YYYY-MM-DD`.
    private String nextReviewDate;
    // required — The item status (`sr_items.status`, VARCHAR(24)), 1–24 characters (Unicode code points); the owner's string, not a closed enum.
    private String status;
    // required — How often the learner lapsed on the item (`sr_items.lapse_count`, SMALLINT).
    private long lapseCount;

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

    public String getRefType() {
        return refType;
    }

    public void setRefType(String refType) {
        this.refType = refType;
    }

    public String getTopicId() {
        return topicId;
    }

    public void setTopicId(String topicId) {
        this.topicId = topicId;
    }

    public String getWrongAnswerId() {
        return wrongAnswerId;
    }

    public void setWrongAnswerId(String wrongAnswerId) {
        this.wrongAnswerId = wrongAnswerId;
    }

    public long getCurrentStep() {
        return currentStep;
    }

    public void setCurrentStep(long currentStep) {
        this.currentStep = currentStep;
    }

    public String getNextReviewDate() {
        return nextReviewDate;
    }

    public void setNextReviewDate(String nextReviewDate) {
        this.nextReviewDate = nextReviewDate;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public long getLapseCount() {
        return lapseCount;
    }

    public void setLapseCount(long lapseCount) {
        this.lapseCount = lapseCount;
    }
}
