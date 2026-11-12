/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Publication output of a block at its `latest_published_version`: the header, the version, the version body and the block's composition sets. CLOSED; every field required.
public final class KePublishedBlockBody {
    // required — Discriminant.
    private String kind;
    // required — `block.id`.
    private String artifactId;
    // required — `block.type` — a ratified block type (the Core CHECK registry; Governance can extend it, so it is not a closed enum here).
    private String type;
    // required — `block.plane`.
    private KeBlockPlane plane;
    // required — `block.subject`.
    private KeSubject subject;
    // required — `block.scope` (e.g. `KPSS/tr-TR`), verbatim.
    private String scope;
    // required, nullable — `block.supports_ref` (lowercase UUID), or `null`.
    private String supportsRef;
    // required — The published version (`block.latest_published_version` = `block_version.version`).
    private String version;
    // required — The open slot: `block_version.body` of that version, carried verbatim as JSON (its structure is out of scope of the frozen documents, Content Spec §1.4). It is canonicalized with the rest of the body (RFC 8785), so key order inside it never affects the hash; its numbers follow the RFC 8785 number rules.
    private Object body;
    // required — Every `block_learning_objective.learning_objective_id` of the block — a set sorted ascending by lowercase UUID text; `[]` when none.
    private java.util.List<String> learningObjectiveIds;
    // required — Every `block_concept.concept_id` of the block — a set sorted ascending by lowercase UUID text; `[]` when none.
    private java.util.List<String> conceptIds;
    // required — Every `block_fact_ref` row of the block, sorted ascending by `factNodeId` (lowercase UUID text), at most one per `factNodeId` (the Core primary key); `[]` when none.
    private java.util.List<KePublishedBlockFactRef> factRefs;
    // required, nullable — For a block whose `type` is `quiz`: every `quiz_assessment.assessment_block_id` of it in COMPOSITION order (`position` ascending, ties broken by the lowercase UUID text), duplicate-free (`[]` when it composes none). For every other block type: `null` (the composition does not exist for it).
    private java.util.List<String> quizAssessmentBlockIds;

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

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public KeBlockPlane getPlane() {
        return plane;
    }

    public void setPlane(KeBlockPlane plane) {
        this.plane = plane;
    }

    public KeSubject getSubject() {
        return subject;
    }

    public void setSubject(KeSubject subject) {
        this.subject = subject;
    }

    public String getScope() {
        return scope;
    }

    public void setScope(String scope) {
        this.scope = scope;
    }

    public String getSupportsRef() {
        return supportsRef;
    }

    public void setSupportsRef(String supportsRef) {
        this.supportsRef = supportsRef;
    }

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public Object getBody() {
        return body;
    }

    public void setBody(Object body) {
        this.body = body;
    }

    public java.util.List<String> getLearningObjectiveIds() {
        return learningObjectiveIds;
    }

    public void setLearningObjectiveIds(java.util.List<String> learningObjectiveIds) {
        this.learningObjectiveIds = learningObjectiveIds;
    }

    public java.util.List<String> getConceptIds() {
        return conceptIds;
    }

    public void setConceptIds(java.util.List<String> conceptIds) {
        this.conceptIds = conceptIds;
    }

    public java.util.List<KePublishedBlockFactRef> getFactRefs() {
        return factRefs;
    }

    public void setFactRefs(java.util.List<KePublishedBlockFactRef> factRefs) {
        this.factRefs = factRefs;
    }

    public java.util.List<String> getQuizAssessmentBlockIds() {
        return quizAssessmentBlockIds;
    }

    public void setQuizAssessmentBlockIds(java.util.List<String> quizAssessmentBlockIds) {
        this.quizAssessmentBlockIds = quizAssessmentBlockIds;
    }
}
