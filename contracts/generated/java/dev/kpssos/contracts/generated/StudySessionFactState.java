/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The complete state of ONE `study_sessions` row after the write (C4: unlike `study.session.changed` v1 it carries `task_id`, `source` (as `TextDigestOrNull` of the nullable TEXT column, `null` iff SQL NULL) and `created_at`, so the mirror reproduces the legacy row and `LegacyMasteryRecompute` ordering), or `null` for a removed row.
public final class StudySessionFactState {
    // required — `study_sessions.date` (DATE NOT NULL; a Europe/Istanbul calendar day), as LegacyDate.
    private String date;
    // required — `study_sessions.subject_id` (VARCHAR(128) NOT NULL), raw.
    private String subjectId;
    // required — `study_sessions.topic_id` (VARCHAR(128) NOT NULL), raw.
    private String topicId;
    // required, nullable — `study_sessions.task_id` (UUID, nullable; a soft reference to a Planner task), or `null`.
    private String taskId;
    // required — `study_sessions.question_count` (SMALLINT), exact.
    private long questionCount;
    // required — `study_sessions.correct` (SMALLINT), exact.
    private long correct;
    // required — `study_sessions.wrong` (SMALLINT), exact.
    private long wrong;
    // required — `study_sessions.blank` (SMALLINT), exact.
    private long blank;
    // required, nullable — `study_sessions.duration_min` (SMALLINT, nullable). An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
    private Long durationMin;
    // required
    private TextDigestOrNull source;
    // required — `study_sessions.created_at` (the table has no `updated_at`).
    private String createdAt;

    public String getDate() {
        return date;
    }

    public void setDate(String date) {
        this.date = date;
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

    public String getTaskId() {
        return taskId;
    }

    public void setTaskId(String taskId) {
        this.taskId = taskId;
    }

    public long getQuestionCount() {
        return questionCount;
    }

    public void setQuestionCount(long questionCount) {
        this.questionCount = questionCount;
    }

    public long getCorrect() {
        return correct;
    }

    public void setCorrect(long correct) {
        this.correct = correct;
    }

    public long getWrong() {
        return wrong;
    }

    public void setWrong(long wrong) {
        this.wrong = wrong;
    }

    public long getBlank() {
        return blank;
    }

    public void setBlank(long blank) {
        this.blank = blank;
    }

    public Long getDurationMin() {
        return durationMin;
    }

    public void setDurationMin(Long durationMin) {
        this.durationMin = durationMin;
    }

    public TextDigestOrNull getSource() {
        return source;
    }

    public void setSource(TextDigestOrNull source) {
        this.source = source;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }
}
