/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal of the ONE Wave 8 per-learner Planner fact stream (T4): the learner's `program_days` and `tasks` row states. `aggregateId` = the learner's user id; `aggregateVersion` = `planner_fact_stream.last_sequence`, gapless per learner, allocated in the same local transaction as the legacy write. Distinct from `learner_planner_days` (`planner.day.changed` v1), which is untouched.
public enum LearnerPlannerFactsAggregateType {
    LearnerPlannerFacts("learner_planner_facts");

    private final String wireValue;

    LearnerPlannerFactsAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static LearnerPlannerFactsAggregateType fromWire(String value) {
        for (LearnerPlannerFactsAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown LearnerPlannerFactsAggregateType wire value: " + value);
    }
}
