/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The complete state of ONE `user_topic_progress` row after the write, or `null` for a removed row (`deleted: true`). Legacy has no completion timestamp, so none is carried; `masteryComponents` = `TextDigestOrNull` of the PostgreSQL `mastery_components::text` rendering (the bytes the producer reads with `RETURNING mastery_components::text`; `null` iff the JSONB column is SQL NULL): raw JSON never rides the outbox (C32, D-W7-27). `id` and `mastery_input_version` are not carried (the row is keyed by `(userId, topicKey)`; the nightly cron bumps the version with no fact, D-W7-14).
public final class TopicProgressFactState {
    // required — `user_topic_progress.is_completed`.
    private boolean isCompleted;
    // required — `user_topic_progress.mastery_score` (SMALLINT), exact. 0 with `masteryCalculatedAt = null` means never computed, not a real 0 (C7).
    private long masteryScore;
    // required
    private TextDigestOrNull masteryComponents;
    // required, nullable — `user_topic_progress.mastery_calculated_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
    private String masteryCalculatedAt;
    // required — `user_topic_progress.created_at`.
    private String createdAt;
    // required — `user_topic_progress.updated_at`.
    private String updatedAt;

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

    public TextDigestOrNull getMasteryComponents() {
        return masteryComponents;
    }

    public void setMasteryComponents(TextDigestOrNull masteryComponents) {
        this.masteryComponents = masteryComponents;
    }

    public String getMasteryCalculatedAt() {
        return masteryCalculatedAt;
    }

    public void setMasteryCalculatedAt(String masteryCalculatedAt) {
        this.masteryCalculatedAt = masteryCalculatedAt;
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
