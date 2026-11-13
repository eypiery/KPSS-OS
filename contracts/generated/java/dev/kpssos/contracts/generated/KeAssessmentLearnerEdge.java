/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One outgoing learner edge of the assessment block.
public final class KeAssessmentLearnerEdge {
    // required
    private KeAssessmentLearnerEdgeType edgeType;
    // required
    private String toId;

    public KeAssessmentLearnerEdgeType getEdgeType() {
        return edgeType;
    }

    public void setEdgeType(KeAssessmentLearnerEdgeType edgeType) {
        this.edgeType = edgeType;
    }

    public String getToId() {
        return toId;
    }

    public void setToId(String toId) {
        this.toId = toId;
    }
}
