/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The difficulty vocabulary — exactly the V017 `chk_question_version_difficulty` list, in order. A nullable difficulty field restates these values inline plus `null`.
public enum QuestionBankDifficulty {
    Kolay("kolay"),
    Orta("orta"),
    Zor("zor");

    private final String wireValue;

    QuestionBankDifficulty(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankDifficulty fromWire(String value) {
        for (QuestionBankDifficulty v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankDifficulty wire value: " + value);
    }
}
