/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The question to revise, the revision the change is based on, and the complete new draft (a revision is never a patch).
public final class QuestionBankReviseQuestionRequest {
    // required
    private String questionId;
    // required — The latest revision the author edited; anything else is STALE_STATE.
    private long basedOnRevision;
    // required
    private QuestionBankDraft draft;

    public String getQuestionId() {
        return questionId;
    }

    public void setQuestionId(String questionId) {
        this.questionId = questionId;
    }

    public long getBasedOnRevision() {
        return basedOnRevision;
    }

    public void setBasedOnRevision(long basedOnRevision) {
        this.basedOnRevision = basedOnRevision;
    }

    public QuestionBankDraft getDraft() {
        return draft;
    }

    public void setDraft(QuestionBankDraft draft) {
        this.draft = draft;
    }
}
