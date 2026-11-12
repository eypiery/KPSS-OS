/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Publication output of a concept (`concept` + `concept_alias` + `concept_redirect`). CLOSED; every field required.
public final class KePublishedConceptBody {
    // required — Discriminant.
    private String kind;
    // required — `concept.id` — the FTA10 stable concept identity.
    private String artifactId;
    // required — `concept.canonical_name`, verbatim (no trimming or Unicode normalization).
    private String canonicalName;
    // required — `concept.short_definition`, verbatim.
    private String shortDefinition;
    // required — `concept.subject`.
    private KeSubject subject;
    // required — Every `concept_alias.alias` of the concept, verbatim, sorted ascending by UTF-16 code units, duplicate-free; `[]` when it has none.
    private java.util.List<String> aliases;
    // required, nullable — `concept_redirect.to_concept_id` where `from_concept_id` is this concept (lowercase UUID), or `null` when it has no redirect.
    private String redirectToConceptId;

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
}
