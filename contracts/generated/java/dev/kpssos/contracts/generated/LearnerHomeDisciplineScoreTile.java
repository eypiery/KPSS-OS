/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Today's discipline score (0–100), or `null` on a neutral day or a day without planned tasks. Sources: planner.days, progress.study_sessions.
public final class LearnerHomeDisciplineScoreTile {
    // required — ready | warming.
    private LearnerHomeTileStatus status;
    // optional, nullable — The score, or `null`.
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
