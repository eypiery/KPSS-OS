/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Record (or replace, before submit) the learner's selection for one attempt question; the attempt and question are path parameters.
public final class RecordAnswerRequest {
    // required, nullable — The selected option id (lowercase canonical UUID), or `null` = blank.
    private String selectedOptionId;

    public String getSelectedOptionId() {
        return selectedOptionId;
    }

    public void setSelectedOptionId(String selectedOptionId) {
        this.selectedOptionId = selectedOptionId;
    }
}
