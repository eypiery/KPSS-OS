/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Publication output of a page (pages have no version table; Core stores only the status). CLOSED; every field required.
public final class KePublishedPageBody {
    // required — Discriminant.
    private String kind;
    // required — `page.id`.
    private String artifactId;
    // required — `page.scope`, verbatim.
    private String scope;
    // required — Every `page_learning_objective.learning_objective_id` of the page — a set sorted ascending by lowercase UUID text; `[]` when none.
    private java.util.List<String> learningObjectiveIds;
    // required — Every `page_block` row of the page in COMPOSITION order (`position` ascending; the Core primary key makes positions unique); `[]` when the page composes nothing.
    private java.util.List<KePublishedPageBlock> blocks;

    public String getKind() {
        return kind;
    }

    public void setKind(String kind) {
        this.kind = kind;
    }

    public String getArtifactId() {
        return artifactId;
    }

    public void setArtifactId(String artifactId) {
        this.artifactId = artifactId;
    }

    public String getScope() {
        return scope;
    }

    public void setScope(String scope) {
        this.scope = scope;
    }

    public java.util.List<String> getLearningObjectiveIds() {
        return learningObjectiveIds;
    }

    public void setLearningObjectiveIds(java.util.List<String> learningObjectiveIds) {
        this.learningObjectiveIds = learningObjectiveIds;
    }

    public java.util.List<KePublishedPageBlock> getBlocks() {
        return blocks;
    }

    public void setBlocks(java.util.List<KePublishedPageBlock> blocks) {
        this.blocks = blocks;
    }
}
