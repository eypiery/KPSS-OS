/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `confirm_required` (default, D-W10-10): the owner is called only after a confirmation by the same principal. `suggest_only`: the proposal is shown and the owner is never called.
public enum AiToolConfirmationMode {
    ConfirmRequired("confirm_required"),
    SuggestOnly("suggest_only");

    private final String wireValue;

    AiToolConfirmationMode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AiToolConfirmationMode fromWire(String value) {
        for (AiToolConfirmationMode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AiToolConfirmationMode wire value: " + value);
    }
}
