/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The legacy datasets whose rows PROVE a learner has KPSS learner-state — exactly the Spring `LegacyLearnerStateDataset` enum (platform-preparation), in its order. Deliberately NOT here: auth.users / profiles (an account, not a learner), settings / preferences, derived insights / daily metrics and content tables.
public enum LegacyLearnerStateDataset {
    USERTOPICPROGRESS("USER_TOPIC_PROGRESS"),
    STUDYSESSIONS("STUDY_SESSIONS"),
    WRONGANSWERS("WRONG_ANSWERS"),
    SRITEMS("SR_ITEMS"),
    SRREVIEWS("SR_REVIEWS"),
    PROGRAMDAYS("PROGRAM_DAYS"),
    TASKS("TASKS"),
    EXAMS("EXAMS"),
    EXAMSUBJECTRESULTS("EXAM_SUBJECT_RESULTS"),
    EXAMTOPICRESULTS("EXAM_TOPIC_RESULTS");

    private final String wireValue;

    LegacyLearnerStateDataset(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static LegacyLearnerStateDataset fromWire(String value) {
        for (LegacyLearnerStateDataset v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown LegacyLearnerStateDataset wire value: " + value);
    }
}
