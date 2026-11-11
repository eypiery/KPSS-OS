/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `assessment.exam.changed` payload: EXACTLY ONE of a LIVE exam state (`deleted: false`, every field present — `AssessmentExamLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `examId` and `deleted` — `AssessmentExamTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
public final class AssessmentExamState {
    // required — Owning learner (`exams.user_id`). Equals the envelope `aggregateId`; never changes for a given `examId`.
    private String userId;
    // required — The `exams-api` `exams` row id.
    private String examId;
    // required — `false` = the exam's complete live state; `true` = TOMBSTONE (the exam was deleted; only `userId`, `examId` and `deleted` are present).
    private boolean deleted;
    // optional — Live only. The exam date (`exams.date`).
    private String date;
    // optional — Live only. The exam's creation instant (`exams.created_at`) as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision) — the ordering tie-breaker after `date`.
    private String createdAt;
    // optional
    private AssessmentExamType type;
    // optional — Live only. Total question count (`exams.total_questions`, SMALLINT, CHECK > 0).
    private Long totalQuestions;
    // optional — Live only. ALL subject results of the exam (an empty array when it has none), ordered by `subjectId` ascending (Unicode code point order — PostgreSQL `COLLATE "C"` on UTF-8), at most one per `subjectId` (the owner's UNIQUE (exam_id, subject_id)). At most 64. The order and uniqueness are producer guarantees JSON Schema cannot express; the hand-written predicates check them.
    private java.util.List<AssessmentExamSubjectResult> subjectResults;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getExamId() {
        return examId;
    }

    public void setExamId(String examId) {
        this.examId = examId;
    }

    public boolean getDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }

    public String getDate() {
        return date;
    }

    public void setDate(String date) {
        this.date = date;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }

    public AssessmentExamType getType() {
        return type;
    }

    public void setType(AssessmentExamType type) {
        this.type = type;
    }

    public Long getTotalQuestions() {
        return totalQuestions;
    }

    public void setTotalQuestions(Long totalQuestions) {
        this.totalQuestions = totalQuestions;
    }

    public java.util.List<AssessmentExamSubjectResult> getSubjectResults() {
        return subjectResults;
    }

    public void setSubjectResults(java.util.List<AssessmentExamSubjectResult> subjectResults) {
        this.subjectResults = subjectResults;
    }
}
