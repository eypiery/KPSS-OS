/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The closed list of scoring rule kinds (= the V022 CHECK). `NET_WRONG_PENALTY`: per section `net = correct - wrong / wrongAnswersPerDeduction` (blank = 0), exact at `netScale`. A new kind is a new contract version.
public enum ExamScoringRuleKind {
    NETWRONGPENALTY("NET_WRONG_PENALTY");

    private final String wireValue;

    ExamScoringRuleKind(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static ExamScoringRuleKind fromWire(String value) {
        for (ExamScoringRuleKind v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown ExamScoringRuleKind wire value: " + value);
    }
}
