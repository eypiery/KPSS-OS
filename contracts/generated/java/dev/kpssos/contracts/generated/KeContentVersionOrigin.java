/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// How a ContentVersion came to exist: `MIGRATION_BASELINE` = minted by the Spring backfill for an artifact `published` at the snapshot watermark (publish_sequence 1); `LEGACY_SHADOW` = minted by the shadow consumer for a Core publish fact (publish_sequence = last + 1).
public enum KeContentVersionOrigin {
    MIGRATIONBASELINE("MIGRATION_BASELINE"),
    LEGACYSHADOW("LEGACY_SHADOW");

    private final String wireValue;

    KeContentVersionOrigin(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeContentVersionOrigin fromWire(String value) {
        for (KeContentVersionOrigin v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeContentVersionOrigin wire value: " + value);
    }
}
