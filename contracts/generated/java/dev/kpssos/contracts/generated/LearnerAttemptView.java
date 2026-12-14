/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One attempt as its owner sees it: the questions in position order and the selections recorded so far (a question with no row is unanswered). Identical before and after submit apart from `status`: the graded outcome is `LearnerResultView`, the answer key never appears.
public final class LearnerAttemptView {
    // required — The attempt id.
    private String attemptId;
    // required
    private AssessmentAttemptStatus status;
    // required — Every attempt question in strictly ascending `position` order (1..n, contiguous), unique by `snapshot.questionVersionId` (producer guarantees checked by `hasLearnerAttemptViewIntegrity`).
    private java.util.List<LearnerAttemptQuestion> questions;
    // required — The recorded selections, at most one per attempt question, in question position order; every `questionVersionId` is a question of this attempt and every non-null `selectedOptionId` is one of that question's option ids (`hasLearnerAttemptViewIntegrity`).
    private java.util.List<LearnerAttemptResponse> responses;

    public String getAttemptId() {
        return attemptId;
    }

    public void setAttemptId(String attemptId) {
        this.attemptId = attemptId;
    }

    public AssessmentAttemptStatus getStatus() {
        return status;
    }

    public void setStatus(AssessmentAttemptStatus status) {
        this.status = status;
    }

    public java.util.List<LearnerAttemptQuestion> getQuestions() {
        return questions;
    }

    public void setQuestions(java.util.List<LearnerAttemptQuestion> questions) {
        this.questions = questions;
    }

    public java.util.List<LearnerAttemptResponse> getResponses() {
        return responses;
    }

    public void setResponses(java.util.List<LearnerAttemptResponse> responses) {
        this.responses = responses;
    }
}
