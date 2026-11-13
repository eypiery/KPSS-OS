/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// When the rationale may reach a learner — exactly the V017 `chk_question_version_release_policy` list. Only ALWAYS releases it with the question itself (decision T7); AFTER_ANSWER / NEVER keep it in the secret table.
public enum QuestionBankRationaleReleasePolicy {
    ALWAYS("ALWAYS"),
    AFTERANSWER("AFTER_ANSWER"),
    NEVER("NEVER");

    private final String wireValue;

    QuestionBankRationaleReleasePolicy(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankRationaleReleasePolicy fromWire(String value) {
        for (QuestionBankRationaleReleasePolicy v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankRationaleReleasePolicy wire value: " + value);
    }
}
