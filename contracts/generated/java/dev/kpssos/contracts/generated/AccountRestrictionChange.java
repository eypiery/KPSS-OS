/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Which change this event records for `restriction`: `set` (the restriction now applies) or `cleared` (it no longer applies).
public enum AccountRestrictionChange {
    Set("set"),
    Cleared("cleared");

    private final String wireValue;

    AccountRestrictionChange(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AccountRestrictionChange fromWire(String value) {
        for (AccountRestrictionChange v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AccountRestrictionChange wire value: " + value);
    }
}
