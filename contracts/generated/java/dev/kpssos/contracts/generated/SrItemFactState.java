/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The complete state of ONE `sr_items` row after the write (C4: unlike `review.item.changed` v1 it carries `created_at` / `updated_at` and the raw, undegraded values), or `null` for a removed row.
public final class SrItemFactState {
    // required — `sr_items.ref_type` (VARCHAR(24) NOT NULL), raw and OPEN (documented: konu / yanlis).
    private String refType;
    // required, nullable — `sr_items.topic_id` (VARCHAR(128), nullable; `null` for a yanlis item). A string of 0-128 code points (LegacyKey128), or `null` when the column is SQL NULL.
    private String topicId;
    // required, nullable — `sr_items.wrong_answer_id` (UUID, nullable), or `null`.
    private String wrongAnswerId;
    // required — `sr_items.current_step` (SMALLINT), exact; the documented ladder is 1 / 3 / 7 / 14 / 30, but an off-ladder step in a pre-CHECK table is carried as is (T22 b).
    private long currentStep;
    // required — `sr_items.next_review_date` (DATE NOT NULL; a UTC calendar date, C17), as LegacyDate.
    private String nextReviewDate;
    // required — `sr_items.status` (VARCHAR(24) NOT NULL), raw and OPEN (documented: aktif / kalici / donduruldu).
    private String status;
    // required — `sr_items.lapse_count` (SMALLINT), exact (negative values included).
    private long lapseCount;
    // required — `sr_items.created_at`.
    private String createdAt;
    // required — `sr_items.updated_at`.
    private String updatedAt;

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
