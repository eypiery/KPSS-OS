/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The week summary; `null` when the window has neither a planned task nor a questions target. Sources: planner.days, progress.study_sessions.
public final class LearnerHomeWeekSummaryTile {
    // required — ready | warming.
    private LearnerHomeTileStatus status;
    // optional — The week summary, or `null`.
    private Object value;

    public LearnerHomeTileStatus getStatus() {
        return status;
    }

    public void setStatus(LearnerHomeTileStatus status) {
        this.status = status;
    }

    public Object getValue() {
        return value;
    }

    public void setValue(Object value) {
        this.value = value;
    }
}
