/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The created question's authoring state, echoed for read-your-writes (§R6): status `draft`, latest revision 1.
public final class QuestionBankCreateQuestionResponse {
    // required
    private String questionId;
    // required
    private QuestionBankStatus status;
    // required — The latest draft revision number (1 after a create).
    private long latestRevision;

    public String getQuestionId() {
        return questionId;
    }

    public void setQuestionId(String questionId) {
        this.questionId = questionId;
    }

    public QuestionBankStatus getStatus() {
        return status;
    }

    public void setStatus(QuestionBankStatus status) {
        this.status = status;
    }

    public long getLatestRevision() {
        return latestRevision;
    }

    public void setLatestRevision(long latestRevision) {
        this.latestRevision = latestRevision;
    }
}
