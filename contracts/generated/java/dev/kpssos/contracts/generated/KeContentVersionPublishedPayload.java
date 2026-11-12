/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The identity and hash of ONE immutable ContentVersion. CLOSED (`additionalProperties: false`): the body, the legacy map row, owner ids and every other column can never ride along.
public final class KeContentVersionPublishedPayload {
    // required — The deterministic ContentVersion id: `UUID.nameUUIDFromBytes(UTF-8("kpss-os:knowledge-engine:v1:content-version:" + artifactKind + ":" + artifactId + ":" + publishSequence))` (RFC 4122 name-based, MD5 / version 3; `artifactId` lowercase, `publishSequence` in decimal without leading zeros). Golden vectors: contracts/conformance/knowledge-engine.content-hash.v1.golden.json `contentVersionIdentity`.
    private String contentVersionId;
    // required
    private KeArtifactKind artifactKind;
    // required
    private String artifactId;
    // required — Per-artifact publish sequence: 1 for the baseline, last + 1 for every shadow publish.
    private long publishSequence;
    // required, nullable — The Core `latest_published_version` this ContentVersion corresponds to (fact node, block); `null` for a concept or page.
    private String legacySemver;
    // required — sha256 of the RFC 8785 canonical JSON of the ContentVersion's `KePublishedArtifactBody`.
    private String contentHash;
    // required
    private KeContentVersionOrigin origin;
    // required — The ContentVersion `published_at` as an RFC 3339 UTC timestamp (`Z`, up to microseconds).
    private String publishedAt;
    // required
    private KePublishedAtSource publishedAtSource;

    public String getContentVersionId() {
        return contentVersionId;
    }

    public void setContentVersionId(String contentVersionId) {
        this.contentVersionId = contentVersionId;
    }

    public KeArtifactKind getArtifactKind() {
        return artifactKind;
    }

    public void setArtifactKind(KeArtifactKind artifactKind) {
        this.artifactKind = artifactKind;
    }

    public String getArtifactId() {
        return artifactId;
    }

    public void setArtifactId(String artifactId) {
        this.artifactId = artifactId;
    }

    public long getPublishSequence() {
        return publishSequence;
    }

    public void setPublishSequence(long publishSequence) {
        this.publishSequence = publishSequence;
    }

    public String getLegacySemver() {
        return legacySemver;
    }

    public void setLegacySemver(String legacySemver) {
        this.legacySemver = legacySemver;
    }

    public String getContentHash() {
        return contentHash;
    }

    public void setContentHash(String contentHash) {
        this.contentHash = contentHash;
    }

    public KeContentVersionOrigin getOrigin() {
        return origin;
    }

    public void setOrigin(KeContentVersionOrigin origin) {
        this.origin = origin;
    }

    public String getPublishedAt() {
        return publishedAt;
    }

    public void setPublishedAt(String publishedAt) {
        this.publishedAt = publishedAt;
    }

    public KePublishedAtSource getPublishedAtSource() {
        return publishedAtSource;
    }

    public void setPublishedAtSource(KePublishedAtSource publishedAtSource) {
        this.publishedAtSource = publishedAtSource;
    }
}
