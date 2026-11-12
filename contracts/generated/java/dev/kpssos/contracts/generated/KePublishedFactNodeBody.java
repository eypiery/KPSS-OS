/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Publication output of a Fact Node at its `latest_published_version` (`fact_node` + that `fact_node_version` row). CLOSED; every field required.
public final class KePublishedFactNodeBody {
    // required — Discriminant.
    private String kind;
    // required — `fact_node.id`.
    private String artifactId;
    // required — `fact_node.concept_id`.
    private String conceptId;
    // required — `fact_node.volatility_tier`.
    private KeVolatilityTier volatilityTier;
    // required — The published version (`fact_node.latest_published_version` = `fact_node_version.version`).
    private String version;
    // required — `fact_node_version.canonical_value` of that version, verbatim.
    private String canonicalValue;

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
}
