/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload: stable identifiers only (§C9.1). The creation time is the envelope `occurredAt`.
public final class PreparationCreatedPayload {
    // required — The newly-created Preparation's identity.
    private String preparationId;
    // required — The owning learner's Supabase Auth `sub`.
    private String userId;
    // required — The pinned ExamVersion's identity.
    private String examVersionId;
    // required — The pinned CurriculumVersion's identity.
    private String curriculumVersionId;

    public String getPreparationId() {
        return preparationId;
    }

    public void setPreparationId(String preparationId) {
        this.preparationId = preparationId;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getExamVersionId() {
        return examVersionId;
    }

    public void setExamVersionId(String examVersionId) {
        this.examVersionId = examVersionId;
    }

    public String getCurriculumVersionId() {
        return curriculumVersionId;
    }

    public void setCurriculumVersionId(String curriculumVersionId) {
        this.curriculumVersionId = curriculumVersionId;
    }
}
