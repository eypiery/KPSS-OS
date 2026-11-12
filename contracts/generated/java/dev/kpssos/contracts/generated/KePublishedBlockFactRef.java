/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `block_fact_ref` row of a published block. CLOSED.
public final class KePublishedBlockFactRef {
    // required — The referenced Fact Node (`block_fact_ref.fact_node_id`).
    private String factNodeId;
    // required — `block_fact_ref.resolution_mode` (default `pinned`, M-07).
    private KeResolutionMode resolutionMode;

    public String getFactNodeId() {
        return factNodeId;
    }

    public void setFactNodeId(String factNodeId) {
        this.factNodeId = factNodeId;
    }

    public KeResolutionMode getResolutionMode() {
        return resolutionMode;
    }

    public void setResolutionMode(KeResolutionMode resolutionMode) {
        this.resolutionMode = resolutionMode;
    }
}
