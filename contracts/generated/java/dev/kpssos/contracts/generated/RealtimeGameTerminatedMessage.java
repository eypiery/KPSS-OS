/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Server -> client session termination notice (D-W12-7).
public final class RealtimeGameTerminatedMessage {
    // required — Message type discriminant (`terminated`).
    private String type;
    // required
    private RealtimeGameTerminationOutcome outcome;

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public RealtimeGameTerminationOutcome getOutcome() {
        return outcome;
    }

    public void setOutcome(RealtimeGameTerminationOutcome outcome) {
        this.outcome = outcome;
    }
}
