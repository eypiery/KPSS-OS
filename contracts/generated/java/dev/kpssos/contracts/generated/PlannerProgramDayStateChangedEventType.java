/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract (`planner.program-day.state.changed`).
public enum PlannerProgramDayStateChangedEventType {
    PlannerProgramDayStateChanged("planner.program-day.state.changed");

    private final String wireValue;

    PlannerProgramDayStateChangedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static PlannerProgramDayStateChangedEventType fromWire(String value) {
        for (PlannerProgramDayStateChangedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown PlannerProgramDayStateChangedEventType wire value: " + value);
    }
}
