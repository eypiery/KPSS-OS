/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The delivery body of ONE KE ContentVersion: EXACTLY ONE of the four closed kind bodies. The kind is the enclosing response's `artifactKind`; only the two verbatim bodies (concept, fact_node) carry their own `kind` discriminant, the block and page bodies are told apart by their closed key sets. The `properties` below are the union of the four shapes (so every language target renders one flat record whose fields are optional); the `oneOf` is the authoritative rule — a body missing a field of its shape, mixing shapes, or carrying any undeclared key is rejected.
public final class KeDeliveryBody {
    // optional — concept and fact_node only (`concept` / `fact_node`).
    private KeArtifactKind kind;
    // optional — concept and fact_node only (verbatim published body).
    private String artifactId;
    // optional — concept only.
    private String canonicalName;
    // optional — concept only.
    private String shortDefinition;
    // optional — concept only.
    private KeSubject subject;
    // optional — concept only.
    private java.util.List<String> aliases;
    // optional, nullable — concept only.
    private String redirectToConceptId;
    // optional — fact_node only.
    private String conceptId;
    // optional — fact_node only.
    private KeVolatilityTier volatilityTier;
    // optional — fact_node only.
    private String version;
    // optional — fact_node only.
    private String canonicalValue;
    // optional — block only.
    private String type;
    // optional — block only — the projected body (see KeDeliveryBlockBody.body).
    private Object body;
    // optional — page only.
    private java.util.List<KeDeliveryResolvedBlock> blocks;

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

    public Object getBody() {
        return body;
    }

    public void setBody(Object body) {
        this.body = body;
    }

    public java.util.List<KeDeliveryResolvedBlock> getBlocks() {
        return blocks;
    }

    public void setBlocks(java.util.List<KeDeliveryResolvedBlock> blocks) {
        this.blocks = blocks;
    }
}
