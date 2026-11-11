/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The streak ending today (neutral days are transparent, an inactive non-neutral day breaks it). Sources: planner.days, progress.study_sessions.
public final class LearnerHomeStreakTile {
    // required — ready | warming.
    private LearnerHomeTileStatus status;
    // optional — The streak in days.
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
