/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The COMPLETE projection-relevant authoritative state of ONE live practice exam of a learner AFTER a committed write: the exam fields plus ALL of its subject results. It is the live `assessment.exam.changed` payload and, unchanged, one `assessment.getExamSnapshot` exam. CLOSED (`additionalProperties: false`): deliberately NOT carried — `name`, `publisher`, `note` (free text stays with the owner), `duration_min`, `updated_at`, topic results, any other column and any Preparation data.
public final class AssessmentExamLiveState {
    // required — Owning learner (`exams.user_id`).
    private String userId;
    // required — The `exams-api` `exams` row id.
    private String examId;
    // required — Always `false` for a live state.
    private boolean deleted;
    // required — The exam date (`exams.date`).
    private String date;
    // required — The exam's creation instant (`exams.created_at`), RFC 3339 UTC (`Z`), up to microsecond precision — the ordering tie-breaker after `date`.
    private String createdAt;
    // required
    private AssessmentExamType type;
    // required — Total question count (`exams.total_questions`, SMALLINT, CHECK > 0).
    private long totalQuestions;
    // required — ALL subject results of the exam (possibly empty), ordered by `subjectId` ascending (Unicode code point order), unique by `subjectId`, at most 64 (order and uniqueness: producer guarantees checked by the hand-written predicates).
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

    public long getTotalQuestions() {
        return totalQuestions;
    }

    public void setTotalQuestions(long totalQuestions) {
        this.totalQuestions = totalQuestions;
    }

    public java.util.List<AssessmentExamSubjectResult> getSubjectResults() {
        return subjectResults;
    }

    public void setSubjectResults(java.util.List<AssessmentExamSubjectResult> subjectResults) {
        this.subjectResults = subjectResults;
    }
}
