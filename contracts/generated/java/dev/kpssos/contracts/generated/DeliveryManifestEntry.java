/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One artifact of a generation. CLOSED; every field required. Schema-level rules (the `if`/`then`/`else` below and in `dependentSchemas`): VISIBILITY — `artifactKind` ∈ {`secure_game_pool`, `learner_question`} ⇒ `visibility: "secure"` (D-W6-13); `artifactKind` ∈ {`catalog`, `topic`, `ke_content_version`} ⇒ `visibility: "public"`. KEY + PROVENANCE per kind — `catalog`: `logicalKey: "catalog"`; `secure_game_pool`: `logicalKey: "secure_game_pool"`; `topic`: `logicalKey` = the topic slug (= the artifact's `slug`); these three baseline kinds carry `sourceVersionId`, `sourcePublishSequence`, `sourceContentHash` and `projectionVersion` = `null`. `ke_content_version`: `logicalKey` = `sourceVersionId` = the ContentVersion id, `sourcePublishSequence` / `sourceContentHash` = the event payload's `publishSequence` / `contentHash`, `projectionVersion: "ke-delivery-v1"`. `learner_question`: `logicalKey` = `sourceVersionId` = the QuestionVersion id, `sourcePublishSequence` / `sourceContentHash` from the event payload, `projectionVersion: null`. STATUS — `READY` ⇒ `artifactKey` is a key and `heldReason` is `null`; `HELD` ⇒ `heldReason` is a non-empty reason and `artifactKey` names the withheld verified bytes, or is `null` when nothing deliverable exists (an owner answer NOT_DELIVERABLE). The `logicalKey = sourceVersionId` equality and the entry sort order are enforced by the runtime predicates (packages/contracts/src/content-delivery-contracts.ts).
public final class DeliveryManifestEntry {
    // required
    private DeliveryArtifactKind artifactKind;
    // required — The entry's logical key within its kind (see the per-kind rule above).
    private String logicalKey;
    // required
    private DeliveryVisibility visibility;
    // required, nullable — sha256(JCS(artifact body)) — the content address of the artifact file (`artifacts/<key>.json` or `secure/<key>.json`). Never `null` for a READY entry.
    private String artifactKey;
    // required, nullable — The owner version id the artifact was fetched for (KE ContentVersion / QB QuestionVersion id, lowercase), or `null` for a baseline kind.
    private String sourceVersionId;
    // required, nullable — The owner's per-artifact publish sequence, or `null` for a baseline kind.
    private Long sourcePublishSequence;
    // required, nullable — The owner's SOURCE content hash from the published event (verified against the fetched artifact, T5), or `null` for a baseline kind.
    private String sourceContentHash;
    // required, nullable — `ke-delivery-v1` for `ke_content_version`; `null` otherwise.
    private String projectionVersion;
    // required
    private DeliveryEntryStatus status;
    // required, nullable — Why a HELD entry is withheld (non-empty); `null` for READY.
    private String heldReason;

    public DeliveryArtifactKind getArtifactKind() {
        return artifactKind;
    }

    public void setArtifactKind(DeliveryArtifactKind artifactKind) {
        this.artifactKind = artifactKind;
    }

    public String getLogicalKey() {
        return logicalKey;
    }

    public void setLogicalKey(String logicalKey) {
        this.logicalKey = logicalKey;
    }

    public DeliveryVisibility getVisibility() {
        return visibility;
    }

    public void setVisibility(DeliveryVisibility visibility) {
        this.visibility = visibility;
    }

    public String getArtifactKey() {
        return artifactKey;
    }

    public void setArtifactKey(String artifactKey) {
        this.artifactKey = artifactKey;
    }

    public String getSourceVersionId() {
        return sourceVersionId;
    }

    public void setSourceVersionId(String sourceVersionId) {
        this.sourceVersionId = sourceVersionId;
    }

    public Long getSourcePublishSequence() {
        return sourcePublishSequence;
    }

    public void setSourcePublishSequence(Long sourcePublishSequence) {
        this.sourcePublishSequence = sourcePublishSequence;
    }

    public String getSourceContentHash() {
        return sourceContentHash;
    }

    public void setSourceContentHash(String sourceContentHash) {
        this.sourceContentHash = sourceContentHash;
    }

    public String getProjectionVersion() {
        return projectionVersion;
    }

    public void setProjectionVersion(String projectionVersion) {
        this.projectionVersion = projectionVersion;
    }

    public DeliveryEntryStatus getStatus() {
        return status;
    }

    public void setStatus(DeliveryEntryStatus status) {
        this.status = status;
    }

    public String getHeldReason() {
        return heldReason;
    }

    public void setHeldReason(String heldReason) {
        this.heldReason = heldReason;
    }
}
