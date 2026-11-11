/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The number of due review items, each counted ONCE. Sources: progress.review_items.
public final class LearnerHomeReviewQueueCountTile {
    // required — ready | warming.
    private LearnerHomeTileStatus status;
    // optional — Due items (`aktif`, `nextReviewDate <= today`).
    private Long value;

    public LearnerHomeTileStatus getStatus() {
        return status;
    }

    public void setStatus(LearnerHomeTileStatus status) {
        this.status = status;
    }

    public Long getValue() {
        return value;
    }

    public void setValue(Long value) {
        this.value = value;
    }
}
