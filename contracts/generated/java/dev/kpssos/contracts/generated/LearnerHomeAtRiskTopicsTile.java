/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The first 3 due review items (`nextReviewDate <= today`, earliest first). Sources: progress.review_items.
public final class LearnerHomeAtRiskTopicsTile {
    // required — ready | warming.
    private LearnerHomeTileStatus status;
    // optional — At most 3 due items.
    private java.util.List<LearnerHomeAtRiskTopic> value;

    public LearnerHomeTileStatus getStatus() {
        return status;
    }

    public void setStatus(LearnerHomeTileStatus status) {
        this.status = status;
    }

    public java.util.List<LearnerHomeAtRiskTopic> getValue() {
        return value;
    }

    public void setValue(java.util.List<LearnerHomeAtRiskTopic> value) {
        this.value = value;
    }
}
