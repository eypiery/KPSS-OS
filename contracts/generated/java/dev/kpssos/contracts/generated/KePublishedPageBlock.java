/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `page_block` composition row of a published page. CLOSED. The row's `position` is not carried: the list order IS the position order.
public final class KePublishedPageBlock {
    // required — `page_block.block_id`.
    private String blockId;
    // required — The pinned `page_block.block_version`.
    private String blockVersion;
    // required — `page_block.resolution_mode`.
    private KeResolutionMode resolutionMode;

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
}
