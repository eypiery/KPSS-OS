/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The artifact the op published and the hash of its published body.
public final class KeLegacyMutationPublication {
    // required
    private KeArtifactKind kind;
    // required
    private String artifactId;
    // required, nullable — The published legacy semver (`latest_published_version`) for a fact node or block; `null` for a concept or page (they have no version).
    private String semver;
    // required — The content_hash of the artifact's `KePublishedArtifactBody` after the commit — Spring compares it with the `content_hash` of the ContentVersion it mints.
    private String bodyHash;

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

    public String getSemver() {
        return semver;
    }

    public void setSemver(String semver) {
        this.semver = semver;
    }

    public String getBodyHash() {
        return bodyHash;
    }

    public void setBodyHash(String bodyHash) {
        this.bodyHash = bodyHash;
    }
}
