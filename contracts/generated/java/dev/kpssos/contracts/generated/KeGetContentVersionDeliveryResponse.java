/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner-safe delivery of ONE published ContentVersion. CLOSED; every field required. This exact object is also the content-api `ke_content_version` artifact body (`KeContentVersionDeliveryArtifact`, content-delivery.v1), whose artifact key is sha256(JCS(this object)).
public final class KeGetContentVersionDeliveryResponse {
    // required — Echo of the request.
    private String contentVersionId;
    // required — `content_version.artifact_kind`; selects the `deliveryBody` shape (concept / fact_node verbatim bodies carry the same `kind`).
    private KeArtifactKind artifactKind;
    // required — `content_version.artifact_id` (the concept / fact node / block / page id).
    private String artifactId;
    // required — `content_version.publish_sequence` — the gapless per-artifact publish sequence (= the event payload `publishSequence`).
    private long publishSequence;
    // required — The SOURCE content hash: `content_version.content_hash` = sha256(JCS(published body)), re-verified by the owner before answering. A consumer checks it equals the event payload `contentHash` (T5). Provenance only — never a cache key (C8).
    private String contentHash;
    // required
    private KeDeliveryProjectionVersion deliveryProjectionVersion;
    // required
    private KeDeliveryBody deliveryBody;
    // required — sha256 hex of the UTF-8 RFC 8785 (JCS) canonical JSON of `deliveryBody`; a consumer recomputes it (T5).
    private String deliveryHash;
    // required — For a page: exactly `deliveryBody.blocks` (the resolved block-CV set the materializer's closure rule checks, T5). For every other kind: `[]`.
    private java.util.List<KeDeliveryResolvedBlock> resolvedBlocks;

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

    public String getContentHash() {
        return contentHash;
    }

    public void setContentHash(String contentHash) {
        this.contentHash = contentHash;
    }

    public KeDeliveryProjectionVersion getDeliveryProjectionVersion() {
        return deliveryProjectionVersion;
    }

    public void setDeliveryProjectionVersion(KeDeliveryProjectionVersion deliveryProjectionVersion) {
        this.deliveryProjectionVersion = deliveryProjectionVersion;
    }

    public KeDeliveryBody getDeliveryBody() {
        return deliveryBody;
    }

    public void setDeliveryBody(KeDeliveryBody deliveryBody) {
        this.deliveryBody = deliveryBody;
    }

    public String getDeliveryHash() {
        return deliveryHash;
    }

    public void setDeliveryHash(String deliveryHash) {
        this.deliveryHash = deliveryHash;
    }

    public java.util.List<KeDeliveryResolvedBlock> getResolvedBlocks() {
        return resolvedBlocks;
    }

    public void setResolvedBlocks(java.util.List<KeDeliveryResolvedBlock> resolvedBlocks) {
        this.resolvedBlocks = resolvedBlocks;
    }
}
