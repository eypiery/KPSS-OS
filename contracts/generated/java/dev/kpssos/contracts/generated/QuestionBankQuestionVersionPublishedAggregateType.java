/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The aggregate is one question (its QuestionVersion stream).
public enum QuestionBankQuestionVersionPublishedAggregateType {
    QuestionBankQuestion("question_bank_question");

    private final String wireValue;

    QuestionBankQuestionVersionPublishedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankQuestionVersionPublishedAggregateType fromWire(String value) {
        for (QuestionBankQuestionVersionPublishedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankQuestionVersionPublishedAggregateType wire value: " + value);
    }
}
