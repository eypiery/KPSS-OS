/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `sr_items` row: every column in its T22 type.
public final class LearningBaselineSrItem {
    // required — `sr_items.id`.
    private String reviewItemId;
    // required — `sr_items.ref_type`, raw and open.
    private String refType;
    // required, nullable — `sr_items.topic_id`. A string of 0-128 code points (LegacyKey128), or `null` when the column is SQL NULL.
    private String topicId;
    // required, nullable — `sr_items.wrong_answer_id`, or `null`.
    private String wrongAnswerId;
    // required — `sr_items.current_step`.
    private long currentStep;
    // required — `sr_items.next_review_date`.
    private String nextReviewDate;
    // required — `sr_items.status`, raw and open.
    private String status;
    // required — `sr_items.lapse_count`.
    private long lapseCount;
    // required — `sr_items.created_at`.
    private String createdAt;
    // required — `sr_items.updated_at`.
    private String updatedAt;

    public String getReviewItemId() {
        return reviewItemId;
    }

    public void setReviewItemId(String reviewItemId) {
        this.reviewItemId = reviewItemId;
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

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }

    public String getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(String updatedAt) {
        this.updatedAt = updatedAt;
    }
}
