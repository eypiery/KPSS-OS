/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The not-yet-started program notice; `null` when the program has started or has no day. Sources: planner.days.
public final class LearnerHomeProgramStartTile {
    // required — ready | warming.
    private LearnerHomeTileStatus status;
    // optional — The program start, or `null`.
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
