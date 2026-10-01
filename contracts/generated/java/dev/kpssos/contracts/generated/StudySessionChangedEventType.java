/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of a study session changed'. Distinct from `study.session.completed` (the occurrence fact).
public enum StudySessionChangedEventType {
    StudySessionChanged("study.session.changed");

    private final String wireValue;

    StudySessionChangedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static StudySessionChangedEventType fromWire(String value) {
        for (StudySessionChangedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown StudySessionChangedEventType wire value: " + value);
    }
}
