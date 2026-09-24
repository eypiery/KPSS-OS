/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// A learner's scoped exam preparation, pinned to one immutable ExamVersion and one immutable CurriculumVersion for its lifetime (§M13.4 'pin ExamVersion(KPSS current) + CurriculumVersion(v1)'). A user may own many Preparation values; this type carries no field that would make 'exactly one per user' a schema-level invariant.
public final class Preparation {
    // required — `preparationId`. For a `migration_baseline` Preparation this is deterministic per (userId, examDefinition, curriculumVersion) (§M13.4); for a `user_created` Preparation it is freshly generated.
    private String id;
    // required — The owning learner's Supabase Auth `sub`. Plain UUID value; not a foreign key. Supabase Auth remains the sole identity authority — this field does not transfer or imply any identity ownership.
    private String userId;
    // required — Cross-context reference to the pinned `ExamVersion.id` (see exam-catalog.v1.json). ID-only; immutable for this Preparation's lifetime.
    private String examVersionId;
    // required — Cross-context reference to the pinned `CurriculumVersion.id` (see curriculum.v1.json). ID-only; immutable for this Preparation's lifetime.
    private String curriculumVersionId;
    // required
    private PreparationOrigin origin;
    // required — When this Preparation was created. For `migration_baseline`, the migration run time, not a fabricated historical date (§M13.4 'no fabrication').
    private String createdAt;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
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

    public PreparationOrigin getOrigin() {
        return origin;
    }

    public void setOrigin(PreparationOrigin origin) {
        this.origin = origin;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }
}
