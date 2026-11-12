/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Exactly one entry per requested id.
public final class KeGetConceptUsabilityResponse {
    // required — The last legacy mutation fact `aggregateVersion` the KE shadow had applied when it answered (the snapshot watermark right after the backfill).
    private long appliedSequence;
    // required — One entry per requested id, ascending by `conceptId` (lowercase UUID text) — the same set as the request, never more, never fewer.
    private java.util.List<KeConceptUsability> concepts;

    public long getAppliedSequence() {
        return appliedSequence;
    }

    public void setAppliedSequence(long appliedSequence) {
        this.appliedSequence = appliedSequence;
    }

    public java.util.List<KeConceptUsability> getConcepts() {
        return concepts;
    }

    public void setConcepts(java.util.List<KeConceptUsability> concepts) {
        this.concepts = concepts;
    }
}
