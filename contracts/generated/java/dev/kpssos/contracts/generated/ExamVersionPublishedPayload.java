/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload: stable identifiers only (§C9.1). The publication time is the envelope `occurredAt`.
public final class ExamVersionPublishedPayload {
    // required — The newly-published ExamVersion's identity.
    private String examVersionId;
    // required — The owning ExamDefinition's identity.
    private String examDefinitionId;

    public String getExamVersionId() {
        return examVersionId;
    }

    public void setExamVersionId(String examVersionId) {
        this.examVersionId = examVersionId;
    }

    public String getExamDefinitionId() {
        return examDefinitionId;
    }

    public void setExamDefinitionId(String examDefinitionId) {
        this.examDefinitionId = examDefinitionId;
    }
}
