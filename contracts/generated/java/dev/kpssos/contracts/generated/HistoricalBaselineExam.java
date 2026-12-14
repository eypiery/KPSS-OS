/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One legacy `exams` row with all of its results: EXACTLY the T7 record members (the canonical hash input, `net` aside, which the hash encodes as a 2-fraction-digit string). Nullability follows the exams DDL.
public final class HistoricalBaselineExam {
    // required — `exams.id` (lowercase canonical UUID; = the Spring result id, D-W9-5).
    private String id;
    // required — `exams.user_id` (lowercase canonical UUID); equals the enclosing user's id.
    private String userId;
    // required — `exams.date` as `YYYY-MM-DD`.
    private String date;
    // required — `exams.name` (TEXT NOT NULL), verbatim.
    private String name;
    // required, nullable — `exams.publisher` verbatim, or `null` when SQL NULL (`""` stays `""`).
    private String publisher;
    // required, nullable — `exams.note` verbatim, or `null` when SQL NULL (`""` stays `""`).
    private String note;
    // required — `exams.type` (VARCHAR(32) NOT NULL), the legacy string verbatim.
    private String type;
    // required, nullable — `exams.duration_min` (SMALLINT, NULL or > 0).
    private Long durationMin;
    // required — `exams.total_questions` (SMALLINT, > 0).
    private long totalQuestions;
    // required — `exams.created_at`, RFC 3339 UTC with exactly 6 fraction digits and `Z`, formatted in SQL.
    private String createdAt;
    // required — `exams.updated_at`, RFC 3339 UTC with exactly 6 fraction digits and `Z`, formatted in SQL.
    private String updatedAt;
    // required — Every `exam_subject_results` row of the exam (possibly empty), unique by `subjectId` (the owner's UNIQUE (exam_id, subject_id)), sorted by `subjectId` in ordinal UTF-16 code-unit order (`hasHistoricalResultsBaselineRecordOrder`).
    private java.util.List<HistoricalBaselineSubjectResult> subjects;
    // required — Every `exam_topic_results` row of the exam (`[]` when none), unique by `topicId`, sorted by `topicId` in ordinal UTF-16 code-unit order.
    private java.util.List<HistoricalBaselineTopicResult> topics;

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

    public String getDate() {
        return date;
    }

    public void setDate(String date) {
        this.date = date;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getPublisher() {
        return publisher;
    }

    public void setPublisher(String publisher) {
        this.publisher = publisher;
    }

    public String getNote() {
        return note;
    }

    public void setNote(String note) {
        this.note = note;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public Long getDurationMin() {
        return durationMin;
    }

    public void setDurationMin(Long durationMin) {
        this.durationMin = durationMin;
    }

    public long getTotalQuestions() {
        return totalQuestions;
    }

    public void setTotalQuestions(long totalQuestions) {
        this.totalQuestions = totalQuestions;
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

    public java.util.List<HistoricalBaselineSubjectResult> getSubjects() {
        return subjects;
    }

    public void setSubjects(java.util.List<HistoricalBaselineSubjectResult> subjects) {
        this.subjects = subjects;
    }

    public java.util.List<HistoricalBaselineTopicResult> getTopics() {
        return topics;
    }

    public void setTopics(java.util.List<HistoricalBaselineTopicResult> topics) {
        this.topics = topics;
    }
}
