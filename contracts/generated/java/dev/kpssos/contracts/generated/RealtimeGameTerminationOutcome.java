/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Typed terminal outcome on session termination (D-W12-7, D-W12-8, D-W12-17, D-W12-18).
public enum RealtimeGameTerminationOutcome {
    Finished("finished"),
    Expired("expired"),
    SafeTerminated("safe-terminated"),
    IdentityMismatch("identity-mismatch"),
    StartRejected("start-rejected"),
    Overloaded("overloaded"),
    Draining("draining"),
    ProtocolError("protocol-error");

    private final String wireValue;

    RealtimeGameTerminationOutcome(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static RealtimeGameTerminationOutcome fromWire(String value) {
        for (RealtimeGameTerminationOutcome v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown RealtimeGameTerminationOutcome wire value: " + value);
    }
}
