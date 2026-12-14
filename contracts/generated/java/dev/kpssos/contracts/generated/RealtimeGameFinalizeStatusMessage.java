/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Server -> client finalization lifecycle update (D-W12-7, §RT23).
public final class RealtimeGameFinalizeStatusMessage {
    // required — Message type discriminant (`finalize-status`).
    private String type;
    // required
    private RealtimeGameFinalizeState state;

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public RealtimeGameFinalizeState getState() {
        return state;
    }

    public void setState(RealtimeGameFinalizeState state) {
        this.state = state;
    }
}
