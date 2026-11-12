/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The published body of ONE artifact: EXACTLY ONE of the four closed kind bodies, selected by `kind`. The `properties` below are the union of the four shapes (so every language target renders one flat record whose kind-specific fields are optional); the `oneOf` is the authoritative rule — a body missing a field of its kind, carrying a field of another kind, or carrying any undeclared key is rejected.
public final class KePublishedArtifactBody {
    // required
    private KeArtifactKind kind;
    // required
    private String artifactId;
    // optional — concept only.
    private String canonicalName;
    // optional — concept only.
    private String shortDefinition;
    // optional — concept and block.
    private KeSubject subject;
    // optional — concept only.
    private java.util.List<String> aliases;
    // optional, nullable — concept only.
    private String redirectToConceptId;
    // optional — fact_node only.
    private String conceptId;
    // optional — fact_node only.
    private KeVolatilityTier volatilityTier;
    // optional — fact_node and block.
    private String version;
    // optional — fact_node only.
    private String canonicalValue;
    // optional — block only.
    private String type;
    // optional — block only.
    private KeBlockPlane plane;
    // optional — block and page.
    private String scope;
    // optional, nullable — block only.
    private String supportsRef;
    // optional — block only — the open slot.
    private Object body;
    // optional — block and page.
    private java.util.List<String> learningObjectiveIds;
    // optional — block only.
    private java.util.List<String> conceptIds;
    // optional — block only.
    private java.util.List<KePublishedBlockFactRef> factRefs;
    // optional, nullable — block only.
    private java.util.List<String> quizAssessmentBlockIds;
    // optional — page only.
    private java.util.List<KePublishedPageBlock> blocks;

    public KeArtifactKind getKind() {
        return kind;
    }

    public void setKind(KeArtifactKind kind) {
        this.kind = kind;
    }

    public String getArtifactId() {
        return artifactId;
    }

    public void setArtifactId(String artifactId) {
        this.artifactId = artifactId;
    }

    public String getCanonicalName() {
        return canonicalName;
    }

    public void setCanonicalName(String canonicalName) {
        this.canonicalName = canonicalName;
    }

    public String getShortDefinition() {
        return shortDefinition;
    }

    public void setShortDefinition(String shortDefinition) {
        this.shortDefinition = shortDefinition;
    }

    public KeSubject getSubject() {
        return subject;
    }

    public void setSubject(KeSubject subject) {
        this.subject = subject;
    }

    public java.util.List<String> getAliases() {
        return aliases;
    }

    public void setAliases(java.util.List<String> aliases) {
        this.aliases = aliases;
    }

    public String getRedirectToConceptId() {
        return redirectToConceptId;
    }

    public void setRedirectToConceptId(String redirectToConceptId) {
        this.redirectToConceptId = redirectToConceptId;
    }

    public String getConceptId() {
        return conceptId;
    }

    public void setConceptId(String conceptId) {
        this.conceptId = conceptId;
    }

    public KeVolatilityTier getVolatilityTier() {
        return volatilityTier;
    }

    public void setVolatilityTier(KeVolatilityTier volatilityTier) {
        this.volatilityTier = volatilityTier;
    }

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public String getCanonicalValue() {
        return canonicalValue;
    }

    public void setCanonicalValue(String canonicalValue) {
        this.canonicalValue = canonicalValue;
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

    public java.util.List<KePublishedPageBlock> getBlocks() {
        return blocks;
    }

    public void setBlocks(java.util.List<KePublishedPageBlock> blocks) {
        this.blocks = blocks;
    }
}
