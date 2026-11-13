/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The question, the revision under review (must be the latest, else STALE_STATE), the outcome and an optional note.
public final class QuestionBankReviewQuestionRequest {
    // required
    private String questionId;
    // required — The revision under review (the latest).
    private long revision;
    // required
    private QuestionBankReviewOutcome outcome;
    // required, nullable — An optional reviewer note (V017 bound: 4000 characters), or `null`.
    private String note;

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

    public String getNote() {
        return note;
    }

    public void setNote(String note) {
        this.note = note;
    }
}
