/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `study_sessions` row: every column in its T22 type, `source` raw.
public final class LearningBaselineStudySession {
    // required — `study_sessions.id`.
    private String studySessionId;
    // required — `study_sessions.date`.
    private String date;
    // required — `study_sessions.subject_id`.
    private String subjectId;
    // required — `study_sessions.topic_id`.
    private String topicId;
    // required, nullable — `study_sessions.task_id`, or `null`.
    private String taskId;
    // required — `study_sessions.question_count`.
    private long questionCount;
    // required — `study_sessions.correct`.
    private long correct;
    // required — `study_sessions.wrong`.
    private long wrong;
    // required — `study_sessions.blank`.
    private long blank;
    // required, nullable — `study_sessions.duration_min`. An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
    private Long durationMin;
    // required, nullable — `study_sessions.source`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
    private String source;
    // required — `study_sessions.created_at`.
    private String createdAt;

    public String getStudySessionId() {
        return studySessionId;
    }

    public void setStudySessionId(String studySessionId) {
        this.studySessionId = studySessionId;
    }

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

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = source;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }
}
