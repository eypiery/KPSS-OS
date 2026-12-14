/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Server-only live session state stored in a §RT22 Class-C checkpoint.
public enum RealtimeGameCheckpointStatus {
    Active("active"),
    Finalizing("finalizing"),
    SafeTerminated("safe-terminated"),
    Finished("finished"),
    Expired("expired");

    private final String wireValue;

    RealtimeGameCheckpointStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static RealtimeGameCheckpointStatus fromWire(String value) {
        for (RealtimeGameCheckpointStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown RealtimeGameCheckpointStatus wire value: " + value);
    }
}
