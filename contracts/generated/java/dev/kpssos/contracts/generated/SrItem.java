/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

public final class SrItem {
    // required — RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
    private String id;
    // required — Verified JWT sub of the owning learner.
    private String userId;
    // required
    private SrRefType refType;
    // optional, nullable — Present for refType=konu; null otherwise.
    private String topicId;
    // optional, nullable — Present for refType=yanlis; null otherwise.
    private String wrongAnswerId;
    // required
    private long currentStep;
    // required — ISO-8601 calendar date, e.g. 2026-09-07.
    private String nextReviewDate;
    // required
    private SrItemStatus status;
    // required — Number of times the learner lapsed on this item.
    private long lapseCount;
    // required — ISO-8601 / RFC 3339 timestamp in UTC, e.g. 2026-09-07T12:00:00.000Z.
    private String createdAt;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public SrRefType getRefType() {
        return refType;
    }

    public void setRefType(SrRefType refType) {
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

    public SrItemStatus getStatus() {
        return status;
    }

    public void setStatus(SrItemStatus status) {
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
}
