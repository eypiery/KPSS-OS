/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The responding legacy owner: `progress` (progress-api: USER_TOPIC_PROGRESS, STUDY_SESSIONS, WRONG_ANSWERS, SR_ITEMS, SR_REVIEWS), `planner` (planner-api: PROGRAM_DAYS, TASKS), `assessment` (exams-api: EXAMS, EXAM_SUBJECT_RESULTS, EXAM_TOPIC_RESULTS).
public enum LegacyLearnerStateOwner {
    Progress("progress"),
    Planner("planner"),
    Assessment("assessment");

    private final String wireValue;

    LegacyLearnerStateOwner(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static LegacyLearnerStateOwner fromWire(String value) {
        for (LegacyLearnerStateOwner v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown LegacyLearnerStateOwner wire value: " + value);
    }
}
