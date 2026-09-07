/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract. The semantic event TYPE does not change across payload MAJOR versions (§C12.1) — it is exactly `study.session.completed`, identical to v1.
public enum StudySessionCompletedV2EventType {
    StudySessionCompleted("study.session.completed");

    private final String wireValue;

    StudySessionCompletedV2EventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static StudySessionCompletedV2EventType fromWire(String value) {
        for (StudySessionCompletedV2EventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown StudySessionCompletedV2EventType wire value: " + value);
    }
}
