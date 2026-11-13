/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract.
public enum QuestionBankQuestionVersionPublishedEventType {
    QuestionBankQuestionVersionPublished("question_bank.question_version.published");

    private final String wireValue;

    QuestionBankQuestionVersionPublishedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankQuestionVersionPublishedEventType fromWire(String value) {
        for (QuestionBankQuestionVersionPublishedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankQuestionVersionPublishedEventType wire value: " + value);
    }
}
