/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One page composition pin resolved to the block ContentVersion it delivers (W6-K `PageBlockResolver`): pinned → the unique block CV whose `legacy_semver` equals `blockVersion` (ambiguity fails closed); tracking → the block CV with the max `publish_sequence` within the pin's MAJOR (Content_Specification §9.4), failing closed when that CV is older than the pin; missing → fails closed (no delivery body). CLOSED.
public final class KeDeliveryResolvedBlock {
    // required — `page_block.block_id`.
    private String blockId;
    // required — The pinned `page_block.block_version` from the published page body (verbatim, also for a tracking pin).
    private String blockVersion;
    // required — `page_block.resolution_mode`.
    private KeResolutionMode resolutionMode;
    // required — The resolved block ContentVersion id (`knowledge_engine.content_version.id`).
    private String contentVersionId;
    // required — 0-based composition position (the index of this pin in the published page `blocks` list).
    private long position;

    public String getBlockId() {
        return blockId;
    }

    public void setBlockId(String blockId) {
        this.blockId = blockId;
    }

    public String getBlockVersion() {
        return blockVersion;
    }

    public void setBlockVersion(String blockVersion) {
        this.blockVersion = blockVersion;
    }

    public KeResolutionMode getResolutionMode() {
        return resolutionMode;
    }

    public void setResolutionMode(KeResolutionMode resolutionMode) {
        this.resolutionMode = resolutionMode;
    }

    public String getContentVersionId() {
        return contentVersionId;
    }

    public void setContentVersionId(String contentVersionId) {
        this.contentVersionId = contentVersionId;
    }

    public long getPosition() {
        return position;
    }

    public void setPosition(long position) {
        this.position = position;
    }
}
