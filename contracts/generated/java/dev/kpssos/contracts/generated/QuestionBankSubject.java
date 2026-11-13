/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The question subject — exactly the V017 `chk_question_subject` list (the five fixed KE subjects), in order.
public enum QuestionBankSubject {
    Matematik("matematik"),
    Tarih("tarih"),
    Cografya("cografya"),
    Vatandaslik("vatandaslik"),
    Turkce("turkce");

    private final String wireValue;

    QuestionBankSubject(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankSubject fromWire(String value) {
        for (QuestionBankSubject v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankSubject wire value: " + value);
    }
}
