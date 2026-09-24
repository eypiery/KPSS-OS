/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// A published, immutable curriculum version (§M13: 'immutable publish: CurriculumVersion v1'). No draft state is represented — existence of a CurriculumVersion value means it is published.
public final class CurriculumVersion {
    // required — Deterministic `curriculum_version_id` (§M13.2). Immutable once published; a new revision is a new CurriculumVersion.
    private String id;
    // required — When this version was published. Set once; never updated.
    private String publishedAt;
    // required — This version's subject tree, ordered by `order`.
    private java.util.List<CurriculumSubject> subjects;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getPublishedAt() {
        return publishedAt;
    }

    public void setPublishedAt(String publishedAt) {
        this.publishedAt = publishedAt;
    }

    public java.util.List<CurriculumSubject> getSubjects() {
        return subjects;
    }

    public void setSubjects(java.util.List<CurriculumSubject> subjects) {
        this.subjects = subjects;
    }
}
