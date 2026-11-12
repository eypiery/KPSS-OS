/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The exact platform-global account-security restriction vocabulary (owner decision W2-OWN-2). Exact wire literals; MUST NOT be renamed or extended in v1. `global_lock` = every authenticated action of the account is refused; `step_up_required` = sensitive actions require a recent re-authentication.
public enum AccountRestriction {
    GlobalLock("global_lock"),
    StepUpRequired("step_up_required");

    private final String wireValue;

    AccountRestriction(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AccountRestriction fromWire(String value) {
        for (AccountRestriction v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AccountRestriction wire value: " + value);
    }
}
