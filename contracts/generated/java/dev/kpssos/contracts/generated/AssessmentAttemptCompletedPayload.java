/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The CLOSED, bounded payload of one graded attempt.
public final class AssessmentAttemptCompletedPayload {
    // required — The submitted attempt (= the envelope `aggregateId`).
    private String attemptId;
    // required — The attempt owner (the delegated JWT `sub`).
    private String userId;
    // required — The attempt Preparation: the owner's baseline Preparation (D-W9-7).
    private String preparationId;
    // required — The Exam Catalog ExamVersion the attempt pinned (KPSS v1).
    private String examVersionId;
    // required — The `exam-scoring-policy.v1` id the attempt pinned and was graded with.
    private String scoringPolicyId;
    // required — When the attempt was submitted (`attempt.submitted_at`), RFC 3339 UTC.
    private String completedAt;
    // required — One section per Question Bank subject present in the attempt (maxItems = the 5 `QuestionSubject` wire values), unique, in ascending ordinal order of `subject`.
    private java.util.List<AssessmentAttemptCompletedSection> sections;
    // required — Every attempt question in position order, unique by `questionVersionId` (1..120, D-W9-6). The section tallies sum to exactly these outcomes (`hasAssessmentAttemptCompletedTallyIntegrity`).
    private java.util.List<AssessmentAttemptCompletedQuestion> questions;

    public String getAttemptId() {
        return attemptId;
    }

    public void setAttemptId(String attemptId) {
        this.attemptId = attemptId;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getPreparationId() {
        return preparationId;
    }

    public void setPreparationId(String preparationId) {
        this.preparationId = preparationId;
    }

    public String getExamVersionId() {
        return examVersionId;
    }

    public void setExamVersionId(String examVersionId) {
        this.examVersionId = examVersionId;
    }

    public String getScoringPolicyId() {
        return scoringPolicyId;
    }

    public void setScoringPolicyId(String scoringPolicyId) {
        this.scoringPolicyId = scoringPolicyId;
    }

    public String getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(String completedAt) {
        this.completedAt = completedAt;
    }

    public java.util.List<AssessmentAttemptCompletedSection> getSections() {
        return sections;
    }

    public void setSections(java.util.List<AssessmentAttemptCompletedSection> sections) {
        this.sections = sections;
    }

    public java.util.List<AssessmentAttemptCompletedQuestion> getQuestions() {
        return questions;
    }

    public void setQuestions(java.util.List<AssessmentAttemptCompletedQuestion> questions) {
        this.questions = questions;
    }
}
