/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for the ordered aggregate: the learner's set of study sessions. Not the per-session aggregate `study_session` that `study.session.completed` uses.
public enum StudySessionChangedAggregateType {
    LearnerStudySessions("learner_study_sessions");

    private final String wireValue;

    StudySessionChangedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static StudySessionChangedAggregateType fromWire(String value) {
        for (StudySessionChangedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown StudySessionChangedAggregateType wire value: " + value);
    }
}
