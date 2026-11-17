/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The delivery body of a published page: its ordered RESOLVED block-CV set, frozen when the owner route answered (C7: a tracking pin resolves at fetch time). CLOSED; every field required; no `kind` member (the enclosing response carries `artifactKind: page`).
public final class KeDeliveryPageBody {
    // required — One entry per `page_block` row of the published page body, in COMPOSITION order (`position` = 0, 1, 2, … = the index in the published `blocks` list); `[]` when the page composes nothing.
    private java.util.List<KeDeliveryResolvedBlock> blocks;

    public java.util.List<KeDeliveryResolvedBlock> getBlocks() {
        return blocks;
    }

    public void setBlocks(java.util.List<KeDeliveryResolvedBlock> blocks) {
        this.blocks = blocks;
    }
}
