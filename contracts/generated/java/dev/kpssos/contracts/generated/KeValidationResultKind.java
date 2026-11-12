/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Validation verdict (Core `VALIDATION_RESULT_KIND_VALUES`, Validation §6).
public enum KeValidationResultKind {
    Pass("pass"),
    Warn("warn"),
    Fail("fail"),
    NotEvaluated("not_evaluated");

    private final String wireValue;

    KeValidationResultKind(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeValidationResultKind fromWire(String value) {
        for (KeValidationResultKind v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeValidationResultKind wire value: " + value);
    }
}
