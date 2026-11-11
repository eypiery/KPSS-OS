/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Today's tasks (empty when today has no program day). Sources: planner.days.
public final class LearnerHomeTodayTasksTile {
    // required — ready | warming.
    private LearnerHomeTileStatus status;
    // optional — Today's tasks in program order.
    private java.util.List<LearnerHomeTask> value;

    public LearnerHomeTileStatus getStatus() {
        return status;
    }

    public void setStatus(LearnerHomeTileStatus status) {
        this.status = status;
    }

    public java.util.List<LearnerHomeTask> getValue() {
        return value;
    }

    public void setValue(java.util.List<LearnerHomeTask> value) {
        this.value = value;
    }
}
