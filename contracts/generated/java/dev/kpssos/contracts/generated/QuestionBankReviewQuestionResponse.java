/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The recorded review and the question's status after it.
public final class QuestionBankReviewQuestionResponse {
    // required — The review row id (minted by the service).
    private String reviewId;
    // required
    private String questionId;
    // required — The reviewed revision.
    private long revision;
    // required
    private QuestionBankReviewOutcome outcome;
    // required
    private QuestionBankStatus status;

    public String getReviewId() {
        return reviewId;
    }

    public void setReviewId(String reviewId) {
        this.reviewId = reviewId;
    }

    public String getQuestionId() {
        return questionId;
    }

    public void setQuestionId(String questionId) {
        this.questionId = questionId;
    }

    public long getRevision() {
        return revision;
    }

    public void setRevision(long revision) {
        this.revision = revision;
    }

    public QuestionBankReviewOutcome getOutcome() {
        return outcome;
    }

    public void setOutcome(QuestionBankReviewOutcome outcome) {
        this.outcome = outcome;
    }

    public QuestionBankStatus getStatus() {
        return status;
    }

    public void setStatus(QuestionBankStatus status) {
        this.status = status;
    }
}
