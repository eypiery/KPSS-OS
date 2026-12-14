/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner's own current selection for one question of the attempt (`attempt_answer`). Never a correctness marker.
public final class LearnerAttemptResponse {
    // required — The attempt question this selection belongs to.
    private String questionVersionId;
    // required, nullable — The selected option id (one of the snapshot's option ids, lowercase canonical UUID), or `null` = left blank on purpose.
    private String selectedOptionId;

    public String getQuestionVersionId() {
        return questionVersionId;
    }

    public void setQuestionVersionId(String questionVersionId) {
        this.questionVersionId = questionVersionId;
    }

    public String getSelectedOptionId() {
        return selectedOptionId;
    }

    public void setSelectedOptionId(String selectedOptionId) {
        this.selectedOptionId = selectedOptionId;
    }
}
