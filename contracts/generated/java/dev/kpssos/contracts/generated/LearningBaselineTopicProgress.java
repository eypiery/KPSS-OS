/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `user_topic_progress` row: every column in its T22 type, `mastery_components` as its PostgreSQL `::text` rendering (T19: the exact bytes the fact digests), `mastery_input_version` (BIGINT) as decimal text so no value above 2^53 is rounded. `progressId`, `masteryInputVersion` and `updatedAt` are outside the canonical mirror form (T19, D-W7-14) but are returned raw like every other column.
public final class LearningBaselineTopicProgress {
    // required — `user_topic_progress.id`.
    private String progressId;
    // required — `user_topic_progress.topic_id`.
    private String topicKey;
    // required — `user_topic_progress.is_completed`.
    private boolean isCompleted;
    // required — `user_topic_progress.mastery_score`.
    private long masteryScore;
    // required, nullable — `user_topic_progress.mastery_components::text` (the deterministic PostgreSQL rendering), or `null` when the JSONB column is SQL NULL.
    private String masteryComponentsText;
    // required, nullable — `user_topic_progress.mastery_calculated_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
    private String masteryCalculatedAt;
    // required — `user_topic_progress.mastery_input_version` (BIGINT) as decimal text.
    private String masteryInputVersion;
    // required — `user_topic_progress.created_at`.
    private String createdAt;
    // required — `user_topic_progress.updated_at`.
    private String updatedAt;

    public String getProgressId() {
        return progressId;
    }

    public void setProgressId(String progressId) {
        this.progressId = progressId;
    }

    public String getTopicKey() {
        return topicKey;
    }

    public void setTopicKey(String topicKey) {
        this.topicKey = topicKey;
    }

    public boolean getIsCompleted() {
        return isCompleted;
    }

    public void setIsCompleted(boolean isCompleted) {
        this.isCompleted = isCompleted;
    }

    public long getMasteryScore() {
        return masteryScore;
    }

    public void setMasteryScore(long masteryScore) {
        this.masteryScore = masteryScore;
    }

    public String getMasteryComponentsText() {
        return masteryComponentsText;
    }

    public void setMasteryComponentsText(String masteryComponentsText) {
        this.masteryComponentsText = masteryComponentsText;
    }

    public String getMasteryCalculatedAt() {
        return masteryCalculatedAt;
    }

    public void setMasteryCalculatedAt(String masteryCalculatedAt) {
        this.masteryCalculatedAt = masteryCalculatedAt;
    }

    public String getMasteryInputVersion() {
        return masteryInputVersion;
    }

    public void setMasteryInputVersion(String masteryInputVersion) {
        this.masteryInputVersion = masteryInputVersion;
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
