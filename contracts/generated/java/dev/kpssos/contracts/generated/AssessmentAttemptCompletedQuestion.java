/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One graded attempt question: its pinned question version and outcome ONLY (T6 payload bound). No selected option, no key, no content hash, no concept ids.
public final class AssessmentAttemptCompletedQuestion {
    // required — The pinned question version (key of the immutable Assessment `pinned_question` row).
    private String questionVersionId;
    // required
    private AssessmentAttemptOutcome outcome;

    public String getQuestionVersionId() {
        return questionVersionId;
    }

    public void setQuestionVersionId(String questionVersionId) {
        this.questionVersionId = questionVersionId;
    }

    public AssessmentAttemptOutcome getOutcome() {
        return outcome;
    }

    public void setOutcome(AssessmentAttemptOutcome outcome) {
        this.outcome = outcome;
    }
}
