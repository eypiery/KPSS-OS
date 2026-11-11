/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one spaced-repetition review item of a learner changed (or the item disappeared)'.
public enum ReviewItemChangedEventType {
    ReviewItemChanged("review.item.changed");

    private final String wireValue;

    ReviewItemChangedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static ReviewItemChangedEventType fromWire(String value) {
        for (ReviewItemChangedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown ReviewItemChangedEventType wire value: " + value);
    }
}
