/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Provenance discriminant (§M13.4 `preparation.origin = MIGRATION_BASELINE`). `migration_baseline` marks the exactly-one migrated Preparation created for an existing learner at cutover (never fabricated history for a learner who never existed); `user_created` marks any Preparation a user creates themselves after migration.
public enum PreparationOrigin {
    MigrationBaseline("migration_baseline"),
    UserCreated("user_created");

    private final String wireValue;

    PreparationOrigin(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static PreparationOrigin fromWire(String value) {
        for (PreparationOrigin v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown PreparationOrigin wire value: " + value);
    }
}
