/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract (`sr.item.state.changed`).
public enum SrItemStateChangedEventType {
    SrItemStateChanged("sr.item.state.changed");

    private final String wireValue;

    SrItemStateChangedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static SrItemStateChangedEventType fromWire(String value) {
        for (SrItemStateChangedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown SrItemStateChangedEventType wire value: " + value);
    }
}
