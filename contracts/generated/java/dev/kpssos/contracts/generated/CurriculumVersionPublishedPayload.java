/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload: stable identifiers only (§C9.1). The publication time is the envelope `occurredAt`.
public final class CurriculumVersionPublishedPayload {
    // required — The newly-published CurriculumVersion's identity.
    private String curriculumVersionId;

    public String getCurriculumVersionId() {
        return curriculumVersionId;
    }

    public void setCurriculumVersionId(String curriculumVersionId) {
        this.curriculumVersionId = curriculumVersionId;
    }
}
