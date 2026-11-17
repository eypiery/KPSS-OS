/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The QuestionVersion to deliver (on the wire: the `{questionVersionId}` path segment).
public final class QuestionBankGetLearnerQuestionArtifactRequest {
    // required — The immutable QuestionVersion id (= the event payload `questionVersionId`).
    private String questionVersionId;

    public String getQuestionVersionId() {
        return questionVersionId;
    }

    public void setQuestionVersionId(String questionVersionId) {
        this.questionVersionId = questionVersionId;
    }
}
