/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for the ordered aggregate: the learner's set of planner program days.
public enum PlannerDayChangedAggregateType {
    LearnerPlannerDays("learner_planner_days");

    private final String wireValue;

    PlannerDayChangedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static PlannerDayChangedAggregateType fromWire(String value) {
        for (PlannerDayChangedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown PlannerDayChangedAggregateType wire value: " + value);
    }
}
