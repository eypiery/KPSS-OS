/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Start an attempt (D-W9-6): an explicit ordered list of pinned question versions supplied by the BFF. The user and Preparation are server-derived (JWT `sub` → the baseline Preparation, D-W9-7); no selector exists.
public final class StartAttemptRequest {
    // required — The attempt's question versions in position order, unique, 1..120 (≤ Σ questionCount of the pinned ExamVersion).
    private java.util.List<String> questionVersionIds;

    public java.util.List<String> getQuestionVersionIds() {
        return questionVersionIds;
    }

    public void setQuestionVersionIds(java.util.List<String> questionVersionIds) {
        this.questionVersionIds = questionVersionIds;
    }
}
