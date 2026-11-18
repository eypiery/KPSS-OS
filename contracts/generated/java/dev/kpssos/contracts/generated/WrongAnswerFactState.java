/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The complete state of ONE `wrong_answers` row after the write, or `null` for a removed row. Free text by digest (T19, D-W7-6): `source` = `TextDigestOrNull` of `wrong_answers.source` (TEXT, nullable; `null` iff SQL NULL), `correctReasoning` = `TextDigest` of `wrong_answers.correct_reasoning` (TEXT NOT NULL; a raw string is rejected), `tags` = `TagsDigest` of `wrong_answers.tags` (TEXT[] NOT NULL). `photo_path` (an object-storage pointer) is reduced to `hasPhoto` (data minimisation). Nullability follows the DDL exactly.
public final class WrongAnswerFactState {
    // required — `wrong_answers.subject_id` (VARCHAR(128) NOT NULL), raw.
    private String subjectId;
    // required — `wrong_answers.topic_id` (VARCHAR(128) NOT NULL), raw. A change re-keys the wrong answer and its yanlis review items in the shadow (C10).
    private String topicId;
    // required
    private TextDigestOrNull source;
    // required — `wrong_answers.difficulty` (VARCHAR(24) NOT NULL DEFAULT 'orta'), raw and OPEN (documented: kolay / orta / zor).
    private String difficulty;
    // required — `wrong_answers.mistake_reason` (VARCHAR(128) NOT NULL): bounded, so it travels inline, raw, 0-128 code points.
    private String mistakeReason;
    // required
    private TextDigest correctReasoning;
    // required
    private TagsDigest tags;
    // required — `wrong_answers.status` (VARCHAR(24) NOT NULL DEFAULT 'acik'), raw and OPEN (documented: acik / cozuldu / arsiv).
    private String status;
    // required — `wrong_answers.consecutive_correct` (SMALLINT), exact.
    private long consecutiveCorrect;
    // required, nullable — `wrong_answers.exam_id` (UUID, nullable), or `null`.
    private String examId;
    // required — `wrong_answers.photo_path IS NOT NULL`; the pointer itself never leaves progress-api.
    private boolean hasPhoto;
    // required — `wrong_answers.created_at`.
    private String createdAt;
    // required — `wrong_answers.updated_at`.
    private String updatedAt;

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

    public TextDigestOrNull getSource() {
        return source;
    }

    public void setSource(TextDigestOrNull source) {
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

    public TextDigest getCorrectReasoning() {
        return correctReasoning;
    }

    public void setCorrectReasoning(TextDigest correctReasoning) {
        this.correctReasoning = correctReasoning;
    }

    public TagsDigest getTags() {
        return tags;
    }

    public void setTags(TagsDigest tags) {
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

    public boolean getHasPhoto() {
        return hasPhoto;
    }

    public void setHasPhoto(boolean hasPhoto) {
        this.hasPhoto = hasPhoto;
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
