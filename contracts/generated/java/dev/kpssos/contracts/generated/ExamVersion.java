/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// A published, immutable exam version (§M13: 'immutable publish: ... ExamVersion pinned'). No draft state is represented — existence of an ExamVersion value means it is published. `Preparation` (see preparation.v1.json) pins one ExamVersion by ID for its lifetime.
public final class ExamVersion {
    // required — Version-scoped identity. Immutable once published; a new revision is a new ExamVersion, never a mutation of this one.
    private String id;
    // required — Reference to the owning `ExamDefinition.id`. Same bounded context (Exam Catalog); may become a real foreign key in a later persistence slice, but this contract represents it as a plain ID.
    private String examDefinitionId;
    // required — When this version was published. Set once; never updated (immutability invariant).
    private String publishedAt;
    // required — The exam's section layout for this version, ordered by `order`. Every section must reference a real CurriculumSubject by ID.
    private java.util.List<ExamVersionSection> sections;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getExamDefinitionId() {
        return examDefinitionId;
    }

    public void setExamDefinitionId(String examDefinitionId) {
        this.examDefinitionId = examDefinitionId;
    }

    public String getPublishedAt() {
        return publishedAt;
    }

    public void setPublishedAt(String publishedAt) {
        this.publishedAt = publishedAt;
    }

    public java.util.List<ExamVersionSection> getSections() {
        return sections;
    }

    public void setSections(java.util.List<ExamVersionSection> sections) {
        this.sections = sections;
    }
}
