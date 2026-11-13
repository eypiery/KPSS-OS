/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The KE review vocabulary — exactly the V017 `chk_question_review_outcome` list: approve → approved, rework → draft, reject → rejected.
public enum QuestionBankReviewOutcome {
    Approve("approve"),
    Rework("rework"),
    Reject("reject");

    private final String wireValue;

    QuestionBankReviewOutcome(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankReviewOutcome fromWire(String value) {
        for (QuestionBankReviewOutcome v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankReviewOutcome wire value: " + value);
    }
}
