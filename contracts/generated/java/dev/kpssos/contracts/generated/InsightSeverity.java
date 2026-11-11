/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The insight severity (`insights.severity`, CHECK) — exactly the Analytics domain `InsightSeverity` set.
public enum InsightSeverity {
    Bilgi("bilgi"),
    Uyari("uyari"),
    Kritik("kritik");

    private final String wireValue;

    InsightSeverity(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static InsightSeverity fromWire(String value) {
        for (InsightSeverity v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown InsightSeverity wire value: " + value);
    }
}
