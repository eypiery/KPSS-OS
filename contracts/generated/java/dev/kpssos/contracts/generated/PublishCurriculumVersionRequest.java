/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The CurriculumVersion to publish. `id` is caller-supplied (deterministic per §M13.2 for a migration run) so a restartable backfill can reproduce the same identity.
public final class PublishCurriculumVersionRequest {
    // required — The CurriculumVersion identity to publish under. Publication must fail if this ID already exists (immutability — no republish).
    private String id;
    // required — The subject/topic tree to publish, ordered by `order`.
    private java.util.List<CurriculumSubject> subjects;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public java.util.List<CurriculumSubject> getSubjects() {
        return subjects;
    }

    public void setSubjects(java.util.List<CurriculumSubject> subjects) {
        this.subjects = subjects;
    }
}
