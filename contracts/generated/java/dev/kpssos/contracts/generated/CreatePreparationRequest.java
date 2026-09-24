/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The Preparation to create. `id` is caller-supplied so a `migration_baseline` backfill can reproduce the deterministic identity described in §M13.4 across restarts; a `user_created` Preparation supplies a freshly generated ID.
public final class CreatePreparationRequest {
    // required — The Preparation identity to create. Creation must fail if this ID already exists.
    private String id;
    // required — The owning learner's Supabase Auth `sub`.
    private String userId;
    // required — The ExamVersion to pin. Must reference an already-published ExamVersion.
    private String examVersionId;
    // required — The CurriculumVersion to pin. Must reference an already-published CurriculumVersion.
    private String curriculumVersionId;
    // required
    private PreparationOrigin origin;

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
}
