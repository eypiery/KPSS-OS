/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract (`topic.progress.changed`).
public enum TopicProgressChangedEventType {
    TopicProgressChanged("topic.progress.changed");

    private final String wireValue;

    TopicProgressChangedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static TopicProgressChangedEventType fromWire(String value) {
        for (TopicProgressChangedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown TopicProgressChangedEventType wire value: " + value);
    }
}
