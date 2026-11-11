/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `review.item.changed` payload: EXACTLY ONE of a LIVE review-item state (`deleted: false`, every field present — `ReviewItemLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `reviewItemId` and `deleted` — `ReviewItemTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
public final class ReviewItemState {
    // required — Owning learner (`sr_items.user_id`). Equals the envelope `aggregateId`; never changes for a given `reviewItemId`.
    private String userId;
    // required — The `progress-api` `sr_items` row id.
    private String reviewItemId;
    // required — `false` = the item's complete live state; `true` = TOMBSTONE (the item disappeared; only `userId`, `reviewItemId` and `deleted` are present).
    private boolean deleted;
    // optional — Live only. What the item tracks (`sr_items.ref_type`, VARCHAR(24)), 1–24 characters (Unicode code points). Carried as the owner's string (the current domain is `konu` / `yanlis`), not as a closed enum, so that every stored value is representable.
    private String refType;
    // optional, nullable — Live only. Canonical `@kpss/curriculum` topic key (`sr_items.topic_id`, VARCHAR(128)), or `null` when the item has no topic.
    private String topicId;
    // optional, nullable — Live only. The wrong answer the item tracks (`sr_items.wrong_answer_id`, UUID), or `null`.
    private String wrongAnswerId;
    // optional
    private Long currentStep;
    // optional — Live only. The date the item is next due (`sr_items.next_review_date`), `YYYY-MM-DD`.
    private String nextReviewDate;
    // optional — Live only. The item status (`sr_items.status`, VARCHAR(24)), 1–24 characters (Unicode code points). Carried as the owner's string (the current domain is `aktif` / `kalici` / `donduruldu`), not as a closed enum.
    private String status;
    // optional — Live only. How often the learner lapsed on the item (`sr_items.lapse_count`, SMALLINT).
    private Long lapseCount;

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

    public Long getCurrentStep() {
        return currentStep;
    }

    public void setCurrentStep(Long currentStep) {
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

    public Long getLapseCount() {
        return lapseCount;
    }

    public void setLapseCount(Long lapseCount) {
        this.lapseCount = lapseCount;
    }
}
