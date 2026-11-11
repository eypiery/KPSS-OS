/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The insight status (`insights.status`, CHECK) — exactly the Analytics domain `InsightStatus` set.
public enum InsightStatus {
    Aktif("aktif"),
    Okundu("okundu"),
    Cozuldu("cozuldu"),
    Arsiv("arsiv");

    private final String wireValue;

    InsightStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static InsightStatus fromWire(String value) {
        for (InsightStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown InsightStatus wire value: " + value);
    }
}
