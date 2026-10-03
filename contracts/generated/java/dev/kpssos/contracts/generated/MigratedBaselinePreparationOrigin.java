/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The provenance discriminant, constrained to exactly `migration_baseline` (the `migration_baseline` value of preparation.v1 PreparationOrigin). A `user_created` Preparation is unrepresentable in this response: this query can never return one.
public enum MigratedBaselinePreparationOrigin {
    MigrationBaseline("migration_baseline");

    private final String wireValue;

    MigratedBaselinePreparationOrigin(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static MigratedBaselinePreparationOrigin fromWire(String value) {
        for (MigratedBaselinePreparationOrigin v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown MigratedBaselinePreparationOrigin wire value: " + value);
    }
}
