/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The ExamVersion to publish. `id` is supplied by the caller (deterministic-ID generation for a migration run, or freshly generated for a manually-authored version) rather than assigned by the command, so a migration slice can reproduce the same identity across restartable backfill attempts.
public final class PublishExamVersionRequest {
    // required — The ExamVersion identity to publish under. Publication must fail if this ID already exists (immutability — no republish).
    private String id;
    // required — The existing ExamDefinition this version belongs to.
    private String examDefinitionId;
    // required — The section layout to publish, ordered by `order`.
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

    public java.util.List<ExamVersionSection> getSections() {
        return sections;
    }

    public void setSections(java.util.List<ExamVersionSection> sections) {
        this.sections = sections;
    }
}
