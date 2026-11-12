/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Where `published_at` comes from: `LEGACY_FACT` = the commit time of the Core legacy mutation fact; `MIGRATION_TIME` = the migration run time (Core stores no publish time — nothing is fabricated, §M15.2).
public enum KePublishedAtSource {
    LEGACYFACT("LEGACY_FACT"),
    MIGRATIONTIME("MIGRATION_TIME");

    private final String wireValue;

    KePublishedAtSource(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KePublishedAtSource fromWire(String value) {
        for (KePublishedAtSource v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KePublishedAtSource wire value: " + value);
    }
}
