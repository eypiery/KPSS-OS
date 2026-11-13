/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Where a question / version comes from — exactly the V017 `chk_question_origin` list. MIGRATION_BASELINE is always publish sequence 1 and is the only origin that may carry no concept ids (decision T9).
public enum QuestionBankQuestionOrigin {
    AUTHORED("AUTHORED"),
    MIGRATIONBASELINE("MIGRATION_BASELINE");

    private final String wireValue;

    QuestionBankQuestionOrigin(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankQuestionOrigin fromWire(String value) {
        for (QuestionBankQuestionOrigin v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankQuestionOrigin wire value: " + value);
    }
}
