/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract (`wrong.answer.changed`).
public enum WrongAnswerChangedEventType {
    WrongAnswerChanged("wrong.answer.changed");

    private final String wireValue;

    WrongAnswerChangedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static WrongAnswerChangedEventType fromWire(String value) {
        for (WrongAnswerChangedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown WrongAnswerChangedEventType wire value: " + value);
    }
}
