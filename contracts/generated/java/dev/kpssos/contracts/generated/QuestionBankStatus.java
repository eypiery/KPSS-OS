/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The question authoring status — exactly the V017 `chk_question_status` list: the KE content vocabulary plus `rejected` (the terminal outcome of a `reject` review). Transitions (W5-L): draft → review (submit); review → approved | draft | rejected (review approve / rework / reject); approved → published (publish); published → draft (revise: a new draft cycle — the published versions stay immutable and live).
public enum QuestionBankStatus {
    Draft("draft"),
    Review("review"),
    Approved("approved"),
    Published("published"),
    Rejected("rejected"),
    Deprecated("deprecated"),
    Archived("archived");

    private final String wireValue;

    QuestionBankStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankStatus fromWire(String value) {
        for (QuestionBankStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankStatus wire value: " + value);
    }
}
