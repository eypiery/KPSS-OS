/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `wrong_answers` row: every column in its T22 type, free text raw, `photo_path` reduced to `hasPhoto`, `tags` as PostgreSQL `to_jsonb(tags)` renders it.
public final class LearningBaselineWrongAnswer {
    // required — `wrong_answers.id`.
    private String wrongAnswerId;
    // required — `wrong_answers.subject_id`.
    private String subjectId;
    // required — `wrong_answers.topic_id`.
    private String topicId;
    // required — `wrong_answers.photo_path IS NOT NULL`.
    private boolean hasPhoto;
    // required, nullable — `wrong_answers.source`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
    private String source;
    // required — `wrong_answers.difficulty`, raw and open.
    private String difficulty;
    // required — `wrong_answers.mistake_reason` (VARCHAR(128)), raw.
    private String mistakeReason;
    // required — `wrong_answers.correct_reasoning` (TEXT NOT NULL), RAW.
    private String correctReasoning;
    // required — `wrong_answers.tags` (TEXT[] NOT NULL) as `to_jsonb(tags)`: element order, nesting and NULL elements exact.
    private java.util.List<Object> tags;
    // required — `wrong_answers.status`, raw and open.
    private String status;
    // required — `wrong_answers.consecutive_correct`.
    private long consecutiveCorrect;
    // required, nullable — `wrong_answers.exam_id`, or `null`.
    private String examId;
    // required — `wrong_answers.created_at`.
    private String createdAt;
    // required — `wrong_answers.updated_at`.
    private String updatedAt;

    public String getWrongAnswerId() {
        return wrongAnswerId;
    }

    public void setWrongAnswerId(String wrongAnswerId) {
        this.wrongAnswerId = wrongAnswerId;
    }

    public String getSubjectId() {
        return subjectId;
    }

    public void setSubjectId(String subjectId) {
        this.subjectId = subjectId;
    }

    public String getTopicId() {
        return topicId;
    }

    public void setTopicId(String topicId) {
        this.topicId = topicId;
    }

    public boolean getHasPhoto() {
        return hasPhoto;
    }

    public void setHasPhoto(boolean hasPhoto) {
        this.hasPhoto = hasPhoto;
    }

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = source;
    }

    public String getDifficulty() {
        return difficulty;
    }

    public void setDifficulty(String difficulty) {
        this.difficulty = difficulty;
    }

    public String getMistakeReason() {
        return mistakeReason;
    }

    public void setMistakeReason(String mistakeReason) {
        this.mistakeReason = mistakeReason;
    }

    public String getCorrectReasoning() {
        return correctReasoning;
    }

    public void setCorrectReasoning(String correctReasoning) {
        this.correctReasoning = correctReasoning;
    }

    public java.util.List<Object> getTags() {
        return tags;
    }

    public void setTags(java.util.List<Object> tags) {
        this.tags = tags;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public long getConsecutiveCorrect() {
        return consecutiveCorrect;
    }

    public void setConsecutiveCorrect(long consecutiveCorrect) {
        this.consecutiveCorrect = consecutiveCorrect;
    }

    public String getExamId() {
        return examId;
    }

    public void setExamId(String examId) {
        this.examId = examId;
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
