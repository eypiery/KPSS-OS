/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract.
public enum StudySessionCompletedEventType {
    StudySessionCompleted("study.session.completed");

    private final String wireValue;

    StudySessionCompletedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static StudySessionCompletedEventType fromWire(String value) {
        for (StudySessionCompletedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown StudySessionCompletedEventType wire value: " + value);
    }
}
