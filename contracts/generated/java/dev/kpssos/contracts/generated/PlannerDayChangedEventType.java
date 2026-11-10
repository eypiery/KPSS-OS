/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one program day of a learner changed'.
public enum PlannerDayChangedEventType {
    PlannerDayChanged("planner.day.changed");

    private final String wireValue;

    PlannerDayChangedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static PlannerDayChangedEventType fromWire(String value) {
        for (PlannerDayChangedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown PlannerDayChangedEventType wire value: " + value);
    }
}
